// The person's own hands on the mouse, trackpad and keyboard while a task runs. macOS counts the events an agent posts as input too, so
// "seconds since the last input" cannot tell the two apart; every event does say which process posted it, and hardware is process 0.
// The service is told what they do and in which app: only a step that would press or type in that same app waits (src/hands.js).
// Escape pressed twice stops the task. Of the keys only Escape is told from the others; what is typed is never noted. Watching ends with the task.
import AppKit

@MainActor
final class Hands {
    static let shared = Hands()
    /// Quiet after which the Mac is free again: a pause in typing is longer than one in pointing.
    static let afterPointing: TimeInterval = 0.35, afterTyping: TimeInterval = 0.9
    /// Movement below this many points is a table that shook, not a hand.
    private static let nudge: CGFloat = 5

    /// Only for tests, set when the app is started from a test: a press with this mark counts as the person's own hand.
    nonisolated static let testMark = Int64(ProcessInfo.processInfo.environment["JARVIS_TEST_HAND"] ?? "") ?? 0

    private(set) var on = false
    /// When the person last touched anything (CACurrentMediaTime), 0 before the first time.
    private(set) var last: CFTimeInterval = 0
    /// Touched, and let go.
    var onChange: [(Bool) -> Void] = []
    /// Tells the service; `app` is the one they left in front, `kind` what they do: "move" (the pointer or the scroll wheel), "click" or "type".
    var report: (Bool, String?, String) -> Void = { _, _, _ in }
    private(set) var kind = "move"
    /// A click or a key of their own, never one of Jarvis: the listening ends with it (HUDModel).
    var onFirmTouch: () -> Void = {}
    /// Escape twice, one shortly after the other.
    var stopTask: () -> Void = {}
    private static let twice: CFTimeInterval = 0.6, escapeKey: Int64 = 53
    private var escaped: CFTimeInterval = 0
    private var typed = false, moved: CGFloat = 0, movedAt: CFTimeInterval = 0, front: String?, told: CFTimeInterval = 0
    private var tap: CFMachPort?, source: CFRunLoopSource?, timer: Timer?
    var watching: Bool { tap != nil }

    /// Watched while a task runs ("work") and while Jarvis listens ("listening").
    private var reasons: Set<String> = []
    func watch(_ reason: String, _ on: Bool) {
        if on { reasons.insert(reason) } else { reasons.remove(reason) }
        reasons.isEmpty ? stop() : start()
    }

    private func start() {
        guard tap == nil, !QuietHarness.on else { return }
        let kinds: [CGEventType] = [.mouseMoved, .leftMouseDown, .leftMouseUp, .rightMouseDown, .leftMouseDragged, .rightMouseDragged, .scrollWheel, .keyDown]
        let mask = kinds.reduce(CGEventMask(0)) { $0 | CGEventMask(1) << $1.rawValue }
        guard let tap = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .listenOnly, eventsOfInterest: mask, callback: { _, type, event, _ in
            if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
                MainActor.assumeIsolated { Hands.shared.wake() }
            } else if event.getIntegerValueField(.eventSourceUnixProcessID) == 0 || (Hands.testMark != 0 && event.getIntegerValueField(.eventSourceUserData) == Hands.testMark) {
                let far = abs(event.getDoubleValueField(.mouseEventDeltaX)) + abs(event.getDoubleValueField(.mouseEventDeltaY))
                let escape = type == .keyDown && event.getIntegerValueField(.keyboardEventKeycode) == Hands.escapeKey && event.getIntegerValueField(.keyboardEventAutorepeat) == 0
                MainActor.assumeIsolated { if escape { Hands.shared.escape() }; Hands.shared.saw(type, far: far) }
            }
            return Unmanaged.passUnretained(event)
        }, userInfo: nil) else { return }
        self.tap = tap
        front = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
        source = CFMachPortCreateRunLoopSource(nil, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        let t = Timer(timeInterval: 0.1, repeats: true) { _ in MainActor.assumeIsolated { Hands.shared.tick() } }
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    private func stop() {
        if let source { CFRunLoopRemoveSource(CFRunLoopGetMain(), source, .commonModes) }
        if let tap { CFMachPortInvalidate(tap) }
        timer?.invalidate()
        (tap, source, timer) = (nil, nil, nil)
        if on { turn(false) }
    }

    func escape() {
        let now = CACurrentMediaTime()
        if now - escaped < Self.twice { escaped = 0; stopTask() } else { escaped = now }
    }

    /// One event of the hardware.
    func saw(_ type: CGEventType, far: CGFloat) {
        let now = CACurrentMediaTime()
        if type == .mouseMoved, !on {
            moved = now - movedAt > 0.3 ? far : moved + far
            movedAt = now
            guard moved >= Self.nudge else { return }
        }
        // Typing in our own bar is talking to the agent, not work of their own.
        if type == .keyDown, NSApp.isActive || NSApp.keyWindow != nil { return }
        last = now
        typed = type == .keyDown || (typed && on)
        let firm = type == .keyDown ? "type" : [.leftMouseDown, .rightMouseDown, .leftMouseDragged, .rightMouseDragged].contains(type) ? "click" : nil
        if firm != nil, type != .leftMouseDragged, type != .rightMouseDragged { onFirmTouch() }
        let was = kind
        kind = firm ?? (on ? kind : "move")
        if !on { turn(true) } else if kind != was { told = now; tell(true, nil) }
    }

    /// The service needs to know only while a task runs.
    private func tell(_ on: Bool, _ app: String?) { if reasons.contains("work") || !on { report(on, app, kind) } }

    func tick() {
        guard on else { return }
        let now = CACurrentMediaTime()
        if NSEvent.pressedMouseButtons == 0, now - last > (typed ? Self.afterTyping : Self.afterPointing) { return turn(false) }
        if now - told > 1 { told = now; tell(true, nil) }
    }

    private func turn(_ on: Bool) {
        self.on = on
        told = CACurrentMediaTime()
        if on { typed = typed && last > 0 } else { typed = false; moved = 0 }
        let here = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
        let went = !on && here != front && here != Bundle.main.bundleIdentifier ? here : nil
        if on { front = here }
        tell(on, went)
        onChange.forEach { $0(on) }
    }

    private func wake() { if let tap { CGEvent.tapEnable(tap: tap, enable: true) } }
}
