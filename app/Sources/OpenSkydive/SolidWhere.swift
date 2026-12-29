// A clear panel takes the mouse only where something of it is drawn: beside the orb and its pill every click, scroll and drag is for the window
// underneath. macOS lets go of clear points by itself only until a panel is told once to take the mouse again, and the orb has to step aside for
// Jarvis's own clicks; so the panel lets everything through, and is solid just while the pointer is over its body.
import AppKit

@MainActor
final class SolidWhere {
    private let panel: NSPanel, body: (NSPoint) -> Bool, over: (Bool) -> Void, at: (NSPoint?) -> Void
    /// A press by a hand that went to the window underneath: the pointer came so fast, or the body changed so late, that the panel was not solid yet.
    var missed: ((NSPoint) -> Void)?
    /// A press on the panel itself, before its views get it: true when it is dealt with. A view that is just being drawn anew can lose a press.
    var pressed: ((NSPoint) -> Bool)?
    private var inside = false, monitor: Any?, presses: Any?, own: Any?, timer: Timer?, subs: [NSObjectProtocol] = []
    /// Jarvis acts here itself: until then nothing of the panel is solid, and after that not before the pointer has left the place of the click.
    private var freeUntil = Date.distantPast, rest: NSPoint?
    private static let click: TimeInterval = 0.7, away: CGFloat = 4

    /// `body`: whether a point of the screen (AppKit's) is over what is drawn. `over`: the pointer has come or gone. `at`: where it is, nil beside the body.
    init(_ panel: NSPanel, body: @escaping (NSPoint) -> Bool, over: @escaping (Bool) -> Void, at: @escaping (NSPoint?) -> Void = { _ in }) {
        (self.panel, self.body, self.over, self.at) = (panel, body, over, at)
        panel.ignoresMouseEvents = true
        guard !QuietHarness.on else { return }
        monitor = NSEvent.addGlobalMonitorForEvents(matching: [.mouseMoved, .leftMouseUp]) { [weak self] _ in MainActor.assumeIsolated { self?.look() } }
        presses = NSEvent.addGlobalMonitorForEvents(matching: .leftMouseDown) { [weak self] event in
            guard let sender = event.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID), PressSender.isHand(pid_t(sender)) else { return } // Jarvis's own clicks go to the window underneath
            MainActor.assumeIsolated { self?.missed?(NSEvent.mouseLocation) }
        }
        own = NSEvent.addLocalMonitorForEvents(matching: .leftMouseDown) { [weak self] event in
            MainActor.assumeIsolated { self.map { $0.panel === event.window && $0.pressed?(NSEvent.mouseLocation) == true } ?? false } ? nil : event
        }
        // While Jarvis is the app in front (Settings), macOS tells nobody of a pointer over the windows of others.
        for (name, on) in [(NSApplication.didBecomeActiveNotification, true), (NSApplication.didResignActiveNotification, false)] {
            subs.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.poll(on) } })
        }
    }

    private func poll(_ on: Bool) {
        timer?.invalidate()
        timer = on ? Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.look() } } : nil
    }

    /// The pointer has moved, or the body has.
    func look() {
        guard NSEvent.pressedMouseButtons == 0 else { return } // a press or a drag that began here ends here
        let p = NSEvent.mouseLocation
        if Date() < freeUntil { rest = p }
        if let r = rest, body(p), hypot(p.x - r.x, p.y - r.y) <= Self.away { return set(false) }
        rest = nil
        set(body(p))
    }

    func letThrough() {
        freeUntil = Date().addingTimeInterval(Self.click)
        rest = NSEvent.mouseLocation
        set(false)
    }

    private func set(_ on: Bool) {
        at(on ? NSEvent.mouseLocation : nil)
        if panel.ignoresMouseEvents == on { panel.ignoresMouseEvents = !on }
        guard on != inside else { return }
        inside = on
        over(on)
    }
}
