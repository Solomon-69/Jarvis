// The Mac's own pointer, moved to where the agent acts. It is sky blue while the app moves it (BluePointer). The input still goes
// straight to the app (native/), so a click lands even while the pointer is on its way. The person comes first: while
// their hand is on the mouse, or the moment they move it, the pointer is theirs and is not touched.
import AppKit

@MainActor
final class RealPointer: NSObject {
    /// Seconds since the last movement of the mouse or trackpad before the pointer may move by itself.
    static let quiet: TimeInterval = 0.7
    static let duration: TimeInterval = 0.14
    /// How long the pointer stays blue after a step when no task of the bar is running (an outside agent's step).
    static let linger: TimeInterval = 3.5
    /// Whether a task of the bar is running: the pointer stays blue between its steps.
    var busy: () -> Bool = { false }
    private let blue = BluePointer()
    private var watch: Timer?
    private var stepped: CFTimeInterval = 0
    private var link: CADisplayLink?
    private var from = CGPoint.zero, to = CGPoint.zero, start: CFTimeInterval = 0, length = RealPointer.duration

    /// `point` in top-left global screen points, as the service reports it.
    func glide(to point: CGPoint, speed: Double = 1) {
        guard !QuietHarness.on, Self.idle() > Self.quiet, NSEvent.pressedMouseButtons == 0, let here = CGEvent(source: nil)?.location else { return }
        stop()
        stepped = CACurrentMediaTime()
        blue.show(at: here)
        follow()
        from = here
        to = point
        start = CACurrentMediaTime()
        length = Self.duration / max(0.25, speed)
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion || hypot(to.x - from.x, to.y - from.y) < 3 { return warp(to) }
        guard let screen = NSScreen.main else { return warp(to) }
        let link = screen.displayLink(target: self, selector: #selector(frame(_:)))
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    @objc private func frame(_ link: CADisplayLink) {
        let elapsed = CACurrentMediaTime() - start
        // The person moved the mouse meanwhile: leave it where they have it.
        if Self.idle() < elapsed { return stop() }
        let t = min(1, elapsed / length), e = 1 - pow(1 - t, 3)
        warp(CGPoint(x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e))
        if t >= 1 { stop() }
    }

    private func warp(_ p: CGPoint) {
        CGWarpMouseCursorPosition(p)
        CGAssociateMouseAndMouseCursorPosition(1) // no pause of the hand's own movement after a warp
        if blue.shown { blue.show(at: p) }
    }

    /// Gives the pointer back: at the person's first movement, when the task ends, or `linger` after the last step.
    private func follow() {
        guard watch == nil else { return }
        let t = Timer(timeInterval: 1.0 / 60, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                let since = CACurrentMediaTime() - self.stepped
                if Self.idle() < since || (since > (self.busy() ? 120 : Self.linger)) { self.release() }
            }
        }
        RunLoop.main.add(t, forMode: .common)
        watch = t
    }

    /// The task ended: the arrow is back after a moment.
    func finish() {
        stepped = min(stepped, CACurrentMediaTime() - Self.linger + 0.8)
    }

    func release() {
        stop()
        watch?.invalidate()
        watch = nil
        blue.hide()
    }

    private func stop() { link?.invalidate(); link = nil }

    /// Since the last hardware movement; warps do not count.
    private static func idle() -> TimeInterval {
        [CGEventType.mouseMoved, .leftMouseDragged, .leftMouseDown, .scrollWheel].map { CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: $0) }.min() ?? 0
    }
}
