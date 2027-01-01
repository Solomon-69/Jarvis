// A bar that was opened at the orb goes when the person's pointer leaves both, and at once with a swipe of two fingers over them, also while
// Jarvis works; words not sent yet are there again the next time. One that listens at rest, and one opened with a key while the pointer is
// elsewhere stay. Jarvis's own pointer moves during a task and hides nothing.
import AppKit

@MainActor
final class BarLeave {
    static let margin: CGFloat = 40, wait = 0.35, swipe: CGFloat = 24
    private var monitors: [Any] = []
    private var pending: DispatchWorkItem?
    private var been = false, swiped: CGFloat = 0, pressed = Date.distantPast
    /// The person clicked somewhere a moment ago.
    var pressedJustNow: Bool { Date().timeIntervalSince(pressed) < 0.5 }
    /// The orb and the bar together, whether the bar may go now, and what hides it.
    private let area: () -> NSRect, idle: () -> Bool, hide: () -> Void

    init(area: @escaping () -> NSRect, idle: @escaping () -> Bool, hide: @escaping () -> Void) { (self.area, self.idle, self.hide) = (area, idle, hide) }

    func begin() {
        end()
        been = inside
        let kinds: NSEvent.EventTypeMask = [.mouseMoved, .scrollWheel, .leftMouseDown]
        let see: (NSEvent) -> Void = { [weak self] event in
            if let sender = event.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID), !PressSender.isHand(pid_t(sender)) { return }
            if event.type == .leftMouseDown { MainActor.assumeIsolated { self?.pressed = Date() }; return }
            let scroll = event.type == .scrollWheel && event.momentumPhase.isEmpty ? event.scrollingDeltaY : nil
            MainActor.assumeIsolated { self?.saw(scroll) }
        }
        monitors = [NSEvent.addGlobalMonitorForEvents(matching: kinds, handler: see), NSEvent.addLocalMonitorForEvents(matching: kinds) { see($0); return $0 }].compactMap { $0 }
    }

    func end() {
        monitors.forEach(NSEvent.removeMonitor)
        (monitors, pending, swiped) = ([], { pending?.cancel(); return nil }(), 0)
    }

    private var inside: Bool { area().insetBy(dx: -Self.margin, dy: -Self.margin).contains(NSEvent.mouseLocation) }

    private func saw(_ scroll: CGFloat?) {
        if let scroll {
            swiped = inside ? swiped + abs(scroll) : 0
            if swiped > Self.swipe, idle() { go() }
            return
        }
        if inside { been = true; pending?.cancel(); pending = nil; return }
        guard been, pending == nil else { return }
        let work = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.pending = nil
            if !self.inside, self.idle() { self.go() }
        }
        pending = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.wait, execute: work)
    }

    private func go() { end(); hide() }
}
