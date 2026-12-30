import AppKit

/// Drawing with the real mouse, in the window that is in front (src/executor/pen.js brings it there). Each line is one press, a run of
/// small moves and a release. The person's hand stops it at once: the button is let go within a millisecond or two of their first
/// movement, and the service is told how many lines were whole, so it can go on with the next one when they have let go.
enum Pen {
    static let step: CGFloat = 4          // points between two moves; canvases smooth what lies between
    static let beat: useconds_t = 1700    // between two moves: a quick hand, about 2000 points a second
    static let settle: useconds_t = 16000 // before and after a press
    static let gap: useconds_t = 150_000  // a quicker next press joins the line before, or is dropped

    struct Outcome { var lines = 0, segments = 0, stopped: String? }

    static func draw(_ lines: [[CGPoint]], pid: pid_t) -> Outcome {
        var out = Outcome()
        let hand = HumanHand()
        defer { hand.stop() }
        for line in lines where line.count > 1 {
            if hand.touched || Halt.fired { out.stopped = Halt.fired ? "stopped" : "hands"; return out }
            guard owner(at: line[0]) == pid else { out.stopped = "covered"; return out }
            post(.mouseMoved, line[0]); usleep(settle)
            post(.leftMouseDown, line[0]); usleep(settle)
            for (a, b) in zip(line, line.dropFirst()) {
                let n = max(1, Int((hypot(b.x - a.x, b.y - a.y) / step).rounded(.up)))
                for i in 1...n {
                    if hand.touched || Halt.fired {
                        post(.leftMouseUp, CGEvent(source: nil)?.location ?? b)
                        out.stopped = Halt.fired ? "stopped" : "hands"
                        return out
                    }
                    let t = CGFloat(i) / CGFloat(n)
                    post(.leftMouseDragged, CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t))
                    usleep(beat)
                }
            }
            usleep(settle)
            post(.leftMouseUp, line[line.count - 1])
            out.lines += 1; out.segments += line.count - 1
            usleep(gap)
        }
        return out
    }

    /// A real click in a small menu that hangs from its window (a colour picker, a tool's options): many take no click sent in the
    /// background and just close. Only there, only in the app the user sees, and only while their hands are off; else nothing is done.
    static func tap(_ p: CGPoint, pid: pid_t) -> Bool {
        let app = AXUIElementCreateApplication(pid)
        var front: AnyObject?, hit: AXUIElement?
        guard AXUIElementCopyAttributeValue(app, kAXFrontmostAttribute as CFString, &front) == .success, (front as? Bool) == true,
              AXUIElementCopyElementAtPosition(app, Float(p.x), Float(p.y), &hit) == .success, var at = hit else { return false }
        for _ in 0..<12 {
            if AXHelpers.str(at, kAXRoleAttribute) == "AXPopover" {
                post(.mouseMoved, p); usleep(30_000)
                post(.leftMouseDown, p); usleep(45_000)
                post(.leftMouseUp, p); usleep(60_000)
                return true
            }
            var up: AnyObject?
            guard AXUIElementCopyAttributeValue(at, kAXParentAttribute as CFString, &up) == .success, let up, CFGetTypeID(up) == AXUIElementGetTypeID() else { return false }
            at = up as! AXUIElement
        }
        return false
    }

    /// Programs that only show a game running on another computer. They read the mouse itself: a click sent to their window arrives now
    /// and then, one that the pointer really walks to always does (30 December: one button in Fortnite needed seven tries before).
    static let streamed: Set<String> = ["com.nvidia.gfnpc.mall", "com.valvesoftware.steamlink", "com.moonlight-stream.Moonlight"]

    /// A click with the real pointer in such a game: only when it fills the screen in front, and only while the person's hands are off.
    static func press(_ p: CGPoint, count: Int, button: String, holdMs: Int, pid: pid_t) -> Bool {
        guard let app = NSRunningApplication(processIdentifier: pid), app.isActive, streamed.contains(app.bundleIdentifier ?? ""), button == "left",
              owner(at: p) == pid, NSScreen.screens.contains(where: { fills($0, pid) }) else { return false }
        let hand = HumanHand(); defer { hand.stop() }
        var at = CGEvent(source: nil)?.location ?? p
        let way = (dx: Int(p.x - at.x), dy: Int(p.y - at.y)), n = max(1, max(abs(way.dx), abs(way.dy)) / 24); var gone = (x: 0, y: 0)
        for i in 1...n {
            if hand.touched || Halt.fired { return true }
            let to = (x: way.dx * i / n, y: way.dy * i / n), d = (x: to.x - gone.x, y: to.y - gone.y); gone = to
            at.x += CGFloat(d.x); at.y += CGFloat(d.y); walk(.mouseMoved, at, d.x, d.y); usleep(5000)
        }
        usleep(140_000) // the picture of the button under the pointer has to come back from there
        for i in 0..<max(1, count) {
            if hand.touched || Halt.fired { return true }
            walk(.leftMouseDown, at, 0, 0); usleep(useconds_t(max(60, holdMs)) * 1000); walk(.leftMouseUp, at, 0, 0)
            if i + 1 < count { usleep(90_000) }
        }
        return true
    }
    private static func fills(_ screen: NSScreen, _ pid: pid_t) -> Bool {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return list.contains { w in
            guard (w[kCGWindowOwnerPID as String] as? Int).map(pid_t.init) == pid, let b = w[kCGWindowBounds as String] as? [String: CGFloat] else { return false }
            return (b["Width"] ?? 0) >= screen.frame.width && (b["Height"] ?? 0) >= screen.frame.height - 40
        }
    }
    private static func walk(_ type: CGEventType, _ p: CGPoint, _ dx: Int, _ dy: Int) {
        guard let e = CGEvent(mouseEventSource: CGEventSource(stateID: .hidSystemState), mouseType: type, mouseCursorPosition: p, mouseButton: .left) else { return }
        e.setIntegerValueField(.mouseEventDeltaX, value: Int64(dx)); e.setIntegerValueField(.mouseEventDeltaY, value: Int64(dy))
        if type != .mouseMoved { e.setIntegerValueField(.mouseEventClickState, value: 1) }
        e.post(tap: .cghidEventTap)
    }

    private static func post(_ type: CGEventType, _ p: CGPoint) {
        CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap)
    }

    /// The app whose window takes a click at `p` (a palette of the app itself floats above its window; what only shows is skipped).
    private static func owner(at p: CGPoint) -> pid_t? {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        for w in list {
            guard let layer = w[kCGWindowLayer as String] as? Int, layer == 0, let b = w[kCGWindowBounds as String] as? [String: CGFloat],
                  CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: b["Width"] ?? 0, height: b["Height"] ?? 0).contains(p) else { continue }
            return (w[kCGWindowOwnerPID as String] as? Int).map(pid_t.init)
        }
        return nil
    }
}

/// Whether the person touches the mouse, trackpad or keyboard. Events posted by a process carry its id; hardware carries none.
final class HumanHand {
    private let seen = NSLock()
    private var hit = false, moved: CGFloat = 0
    private var tap: CFMachPort?, loop: CFRunLoop?
    var touched: Bool { seen.withLock { hit } }

    init() {
        let ready = DispatchSemaphore(value: 0)
        let thread = Thread { [weak self] in self?.run(ready) }
        thread.qualityOfService = .userInteractive
        thread.start()
        _ = ready.wait(timeout: .now() + 0.5)
    }

    private func run(_ ready: DispatchSemaphore) {
        let kinds: [CGEventType] = [.mouseMoved, .leftMouseDown, .rightMouseDown, .leftMouseDragged, .scrollWheel, .keyDown]
        let mask = kinds.reduce(CGEventMask(0)) { $0 | CGEventMask(1) << $1.rawValue }
        guard let tap = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .listenOnly, eventsOfInterest: mask, callback: { _, type, event, me in
            if let me, event.getIntegerValueField(.eventSourceUnixProcessID) == 0 {
                Unmanaged<HumanHand>.fromOpaque(me).takeUnretainedValue().saw(type, abs(event.getDoubleValueField(.mouseEventDeltaX)) + abs(event.getDoubleValueField(.mouseEventDeltaY)))
            }
            return Unmanaged.passUnretained(event)
        }, userInfo: Unmanaged.passUnretained(self).toOpaque()) else { return _ = ready.signal() }
        self.tap = tap
        loop = CFRunLoopGetCurrent()
        CFRunLoopAddSource(loop, CFMachPortCreateRunLoopSource(nil, tap, 0), .commonModes)
        ready.signal()
        CFRunLoopRun()
    }

    /// A shake of the table is not a hand.
    func saw(_ type: CGEventType, _ far: CGFloat) {
        guard type.rawValue < 0xFFFF_FFFE else { return }
        seen.withLock {
            moved += far
            if (type != .mouseMoved && type != .leftMouseDragged) || moved > 5 { hit = true }
        }
    }

    func stop() {
        if let tap { CFMachPortInvalidate(tap) }
        if let loop { CFRunLoopStop(loop) }
    }
}
