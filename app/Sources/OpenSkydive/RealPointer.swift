// The Mac's own pointer, moved to where the agent acts, in plain view: it glides there on a slight curve, and a click is shown where
// it lands. It is sky blue while the app works (BluePointer), and then it is the only arrow there is. The service waits for it
// (stage.js travel), so what the user sees is what happens. The person comes first (Hands): at their first touch the pointer is the
// Mac's own again and is not moved; when they have let go and the task goes on, it turns blue where they left it.
import AppKit

@MainActor
final class RealPointer: NSObject {
    /// Seconds since the last movement of the mouse or trackpad before the pointer may move by itself.
    static let quiet: TimeInterval = 0.7
    /// No arrow any more: the work itself is what the person sees, and it waits for nothing (Solomon 2026-12-25). `defaults write … showPointer -bool YES` brings it back.
    static let wanted = UserDefaults.standard.bool(forKey: "showPointer")
    /// How long the pointer takes over `d` points; stage.js waits as long.
    static func travel(_ d: CGFloat) -> TimeInterval { 0.16 + min(0.26, Double(d) * 0.00032) }
    /// How long the pointer stays blue after a step when no task of the bar is running (an outside agent's step).
    static let linger: TimeInterval = 3.5
    /// Whether a task of the bar is running: the pointer stays blue between its steps.
    var busy: () -> Bool = { false }
    private let blue = BluePointer()
    private var watch: Timer?
    private var stepped: CFTimeInterval = 0
    /// The task has shown the pointer: it is blue whenever the person's hands are off, until the end.
    private var acted = false
    private var link: CADisplayLink?
    private var from = CGPoint.zero, to = CGPoint.zero, start: CFTimeInterval = 0, length: TimeInterval = 0.2, bend = CGPoint.zero, clicks = false

    /// `point` in top-left global screen points, as the service reports it.
    /// `click`: the step presses there, which the pointer shows as it arrives.
    func glide(to point: CGPoint, speed: Double = 1, click: Bool = false) {
        guard Self.wanted, !QuietHarness.on, !theirs(within: Self.quiet), NSEvent.pressedMouseButtons == 0, let here = CGEvent(source: nil)?.location else { return }
        stop()
        stepped = CACurrentMediaTime()
        acted = true
        blue.show(at: here)
        follow()
        from = here
        to = point
        start = CACurrentMediaTime()
        let d = hypot(to.x - from.x, to.y - from.y), arc = min(46, d * 0.09)
        length = Self.travel(d) / max(1, speed)
        bend = d > 0 ? CGPoint(x: (to.y - from.y) / d * arc, y: -(to.x - from.x) / d * arc) : .zero // a hand never moves dead straight
        clicks = click
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion || d < 3 { return arrive() }
        guard let screen = NSScreen.main else { return arrive() }
        let link = screen.displayLink(target: self, selector: #selector(frame(_:)))
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    @objc private func frame(_ link: CADisplayLink) {
        let elapsed = CACurrentMediaTime() - start
        // The person moved the mouse meanwhile: leave it where they have it.
        if theirs(within: elapsed) { return stop() }
        let t = min(1, elapsed / length), u = pow(t, 0.8), e = u * u * u * (10 + u * (6 * u - 15)) // a hand's speed: leaves gently, arrives softly
        let b = 4 * e * (1 - e)
        if t >= 1 { stop(); return arrive() }
        warp(CGPoint(x: from.x + (to.x - from.x) * e + bend.x * b, y: from.y + (to.y - from.y) * e + bend.y * b))
    }

    private func arrive() {
        warp(to)
        if clicks { blue.press() }
    }

    private func warp(_ p: CGPoint) {
        CGWarpMouseCursorPosition(p)
        CGAssociateMouseAndMouseCursorPosition(1) // no pause of the hand's own movement after a warp
        if blue.shown { blue.show(at: p) }
    }

    /// Keeps the blue arrow on the pointer whoever moves it for the agent (a drawing is another process), until the person's first touch,
    /// the end of the task, or `linger` after the last step.
    private func follow() {
        guard watch == nil else { return }
        let t = Timer(timeInterval: 1.0 / 120, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                let since = CACurrentMediaTime() - self.stepped
                if self.theirs(within: since) || (since > (self.busy() ? 600 : Self.linger)) { return self.release() }
                if self.link == nil, let here = CGEvent(source: nil)?.location { self.blue.show(at: here) }
            }
        }
        RunLoop.main.add(t, forMode: .common)
        watch = t
    }

    /// The person let go and the task goes on.
    func handsOff() {
        guard busy(), acted, watch == nil, let here = CGEvent(source: nil)?.location else { return }
        stepped = CACurrentMediaTime()
        blue.show(at: here)
        follow()
    }

    /// The task ended: the arrow is back after a moment.
    func finish() {
        acted = false
        stepped = min(stepped, CACurrentMediaTime() - Self.linger + 0.8)
    }

    func release() {
        stop()
        watch?.invalidate()
        watch = nil
        blue.hide()
    }

    private func stop() { link?.invalidate(); link = nil }

    /// The person has touched the mouse within `t` seconds. Without the watch on their hands (a step of an outside agent) the Mac's own
    /// count is used, which also counts what an agent posts.
    private func theirs(within t: TimeInterval) -> Bool {
        if Hands.shared.watching { return Hands.shared.on || CACurrentMediaTime() - Hands.shared.last < min(t, Self.quiet) }
        return Self.idle() < t
    }

    private static func idle() -> TimeInterval {
        [CGEventType.mouseMoved, .leftMouseDragged, .leftMouseDown, .scrollWheel].map { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) }.min() ?? 0
    }
}
