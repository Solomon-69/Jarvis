// The Mac's own pointer, moved to where the agent acts, in plain view: it glides there on a slight curve. It is sky blue for as long as the
// agent works (WorkState, BluePointer), and then it is the only arrow there is. Nothing waits for it. The person comes first (Hands): at
// their first touch the pointer is the Mac's own again and is not moved; when they have let go and the task goes on, it is blue where they left it.
import AppKit

@MainActor
final class RealPointer: NSObject {
    /// The work never waits for the pointer (Solomon 2026-12-25). `defaults write … showPointer -bool NO` leaves the pointer alone.
    static let wanted = UserDefaults.standard.object(forKey: "showPointer") as? Bool ?? true
    /// How long the pointer takes over `d` points: seen by the eye, over before the next step.
    static func travel(_ d: CGFloat) -> TimeInterval { 0.04 + min(0.06, Double(d) * 0.00008) }
    private let blue = BluePointer()
    private var watch: Timer?
    private var link: CADisplayLink?
    private var typed: CFTimeInterval = 0, ticks = 0
    private var from = CGPoint.zero, to = CGPoint.zero, start: CFTimeInterval = 0, length: TimeInterval = 0.2, bend = CGPoint.zero

    /// Blue while the agent works, the person's own the moment it does not.
    func work(_ on: Bool) {
        guard Self.wanted, !QuietHarness.on else { return }
        watch?.invalidate()
        watch = nil
        guard on else { stop(); return blue.hide() }
        blue.show()
        let t = Timer(timeInterval: 1.0 / 120, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.tick() } }
        RunLoop.main.add(t, forMode: .common)
        watch = t
    }

    /// The agent types: apps hide the pointer at every key until the mouse moves.
    func typing() { typed = CACurrentMediaTime() }

    private func tick() {
        blue.keep()
        ticks &+= 1
        guard link == nil, ticks % 12 == 0 || CACurrentMediaTime() - typed < 3, NSEvent.pressedMouseButtons == 0, let here = CGEvent(source: nil)?.location else { return }
        // Half a point and back brings a hidden pointer into sight again; it is where it was before the screen is drawn.
        CGWarpMouseCursorPosition(CGPoint(x: here.x + (here.x > 1 ? -0.5 : 0.5), y: here.y))
        CGWarpMouseCursorPosition(here)
        CGAssociateMouseAndMouseCursorPosition(1)
    }

    /// `point` in top-left global screen points, as the service reports it.
    func glide(to point: CGPoint, speed: Double = 1) {
        guard watch != nil, NSEvent.pressedMouseButtons == 0, let here = CGEvent(source: nil)?.location else { return }
        stop()
        from = here
        to = point
        start = CACurrentMediaTime()
        let d = hypot(to.x - from.x, to.y - from.y), arc = min(46, d * 0.09)
        length = Self.travel(d) / max(1, speed)
        bend = d > 0 ? CGPoint(x: (to.y - from.y) / d * arc, y: -(to.x - from.x) / d * arc) : .zero // a hand never moves dead straight
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion || d < 3 { return warp(to) }
        guard let screen = NSScreen.main else { return warp(to) }
        let link = screen.displayLink(target: self, selector: #selector(frame(_:)))
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    @objc private func frame(_ link: CADisplayLink) {
        let t = min(1, (CACurrentMediaTime() - start) / length), u = pow(t, 0.8), e = u * u * u * (10 + u * (6 * u - 15)) // a hand's speed: leaves gently, arrives softly
        let b = 4 * e * (1 - e)
        if t >= 1 { stop(); return warp(to) }
        warp(CGPoint(x: from.x + (to.x - from.x) * e + bend.x * b, y: from.y + (to.y - from.y) * e + bend.y * b))
    }

    private func warp(_ p: CGPoint) {
        CGWarpMouseCursorPosition(p)
        CGAssociateMouseAndMouseCursorPosition(1) // no pause of the hand's own movement after a warp
        blue.keep()
    }

    private func stop() { link?.invalidate(); link = nil }
}
