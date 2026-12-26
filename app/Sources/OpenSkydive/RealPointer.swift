// The Mac's own pointer, moved to where the agent acts, in plain view: it goes there in a straight line (PointerPath). It is navy blue for as long as the
// agent works (WorkState, BluePointer), and then it is the only arrow there is. Nothing waits for it. The person comes first (Hands): at
// their first touch the pointer is the Mac's own again and is not moved; when they have let go and the task goes on, it is blue where they left it.
import AppKit

@MainActor
final class RealPointer: NSObject {
    /// The work never waits for the pointer. `defaults write … showPointer -bool NO` leaves the pointer alone.
    static let wanted = UserDefaults.standard.object(forKey: "showPointer") as? Bool ?? true
    private let blue = BluePointer()
    private var watch: Timer?
    private var link: CADisplayLink?
    private var typed: CFTimeInterval = 0, ticks = 0
    private var path = PointerPath(from: .zero, to: .zero), start: CFTimeInterval = 0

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

    /// Another colour for the pointer that is worn now.
    func recolour() { blue.recolour() }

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
        path = PointerPath(from: here, to: point, speed: speed)
        start = CACurrentMediaTime()
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion || hypot(point.x - here.x, point.y - here.y) < 3 { return warp(point) }
        guard let screen = NSScreen.main else { return warp(point) }
        let link = screen.displayLink(target: self, selector: #selector(frame(_:)))
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    @objc private func frame(_ link: CADisplayLink) {
        let gone = CACurrentMediaTime() - start
        if gone >= path.length { stop() }
        warp(path.point(after: gone))
    }

    private func warp(_ p: CGPoint) {
        CGWarpMouseCursorPosition(p)
        CGAssociateMouseAndMouseCursorPosition(1) // no pause of the hand's own movement after a warp
        blue.keep()
    }

    private func stop() { link?.invalidate(); link = nil }
}
