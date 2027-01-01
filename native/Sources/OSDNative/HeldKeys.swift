import AppKit
import OSDNativeSupport

/// Keys that stay down: one or several at once, for any time. Everything held is let go on Stop, when the app that has them ends or leaves
/// the front, and when nobody has asked for anything for a while, so that no key can stay down by itself.
final class HeldKeys: @unchecked Sendable {
    static let shared = HeldKeys()
    /// Seconds a key stays down without any new request about held keys.
    static let forgotten: TimeInterval = 600
    /// The last part of a wait for the next key of a timeline is not slept but watched, so that the key goes to the millisecond.
    private static let exact: TimeInterval = 0.0045
    private static let repeatAfter: TimeInterval = 0.4, repeatEvery: TimeInterval = 0.033

    private struct Key { let code: CGKeyCode, chars: String, plain: String, modifier: CGEventFlags?; var name = "" }
    private struct Held { let key: Key, pid: pid_t, window: CGWindowID, since: Date }
    private let lock = NSRecursiveLock()
    private var held: [Held] = []
    private var asked = Date()
    /// Which timeline is being pressed: a newer one, or "keyup" for all keys, ends the one before at its next key (a race that went wrong starts again at once).
    private var timeline = 0
    private var watch: DispatchSourceTimer?

    private static let modifiers: [String: (CGKeyCode, CGEventFlags)] = [
        "shift": (56, .maskShift), "ctrl": (59, .maskControl), "control": (59, .maskControl), "alt": (58, .maskAlternate), "opt": (58, .maskAlternate),
        "option": (58, .maskAlternate), "cmd": (55, .maskCommand), "command": (55, .maskCommand), "super": (55, .maskCommand), "meta": (55, .maskCommand), "fn": (63, .maskSecondaryFn),
    ]

    /// `with`: the names held together. Beside cmd or ctrl it is a shortcut, and that is a letter; else the place counts (KeyInput.place).
    private static func key(_ name: String, with others: [String] = []) throws -> Key {
        let shortcut = others.contains { ["cmd", "command", "super", "meta", "ctrl", "control"].contains($0.lowercased()) }
        if let (code, flag) = modifiers[name.lowercased()] { return Key(code: code, chars: "", plain: "", modifier: flag, name: name.lowercased()) }
        guard let code = shortcut ? KeyInput.keyCode(for: name, command: true)?.0 : KeyInput.place(for: name) else { throw NativeError.invalidArgs("unknown key: \(name)") }
        let (chars, plain) = KeyInput.keyCharacters(for: name, flags: [])
        return Key(code: code, chars: chars, plain: plain, modifier: nil, name: name.lowercased())
    }

    /// "keydown": they stay down until "keyup", Stop, or the watch lets them go.
    func down(_ names: [String], pid: pid_t) throws -> [String: Any] {
        let before = lock.withLock { held.compactMap(\.key.modifier) }, shortcut = before.contains(.maskCommand) || before.contains(.maskControl) // held since an earlier step
        let keys = try names.map { try Self.key($0, with: names + (shortcut ? ["cmd"] : [])) }, window = AppResolver.mainWindow(pid: pid)?.id ?? 0
        try lock.withLock {
            try Halt.check()
            asked = Date()
            for k in keys { press(k, pid: pid, window: window) }
            startWatch()
        }
        return ["held": count]
    }

    /// "keyup": these, or all.
    func up(_ names: [String]?, pid: pid_t) throws -> [String: Any] {
        let ended = try names.map { try $0.map { (try Self.key($0).modifier, $0.lowercased()) } } // by its name: the place of one letter is the key of another on some keyboards
        lock.withLock {
            asked = Date()
            if ended == nil { timeline += 1 }
            for h in held.reversed() where h.pid == pid && ended?.contains { $0.0 != nil ? $0.0 == h.key.modifier : $0.1 == h.key.name } ?? true { release(h.key.code, pid: pid) }
        }
        return ["held": count]
    }

    /// "hold": a whole timeline in one request, so that no wait of the network or the AI lies between two keys.
    func play(_ presses: [KeyTimeline.Press], mouse: [KeyTimeline.Mouse] = [], pid: pid_t, beat: (mark: Int, phase: Double)? = nil) throws -> [String: Any] {
        let keys = Dictionary(try presses.map { p in (p.key, try Self.key(p.key, with: presses.map(\.key))) }, uniquingKeysWith: { a, _ in a })
        let window = AppResolver.mainWindow(pid: pid)?.id ?? 0
        let screen = beat == nil ? nil : ScreenBeat.read(), clock = CACurrentMediaTime()
        let began = Date().addingTimeInterval(screen.map { ScreenBeat.start(mark: Double(beat!.mark) / 1000, phase: beat!.phase, from: clock, beat: $0) - clock } ?? 0)
        var late: TimeInterval = 0
        let mine = lock.withLock { () -> Int in timeline += 1; return timeline }
        var cut: Bool { lock.withLock { timeline != mine } }
        let hand = mouse.isEmpty ? nil : GameMouse(pid: pid)
        if let hand, mouse.contains(where: { $0.button != nil }), !hand.mayPress() { throw NativeError.failed("a button or a field lies in the middle of the window: press it by its name; {button} is for a game with a 3D view") }
        defer { hand?.letGo(); lock.withLock { if timeline == mine { for k in keys.values { release(k.code, pid: pid) } } } }
        enum Act { case key(KeyTimeline.Beat), mouse(KeyTimeline.MouseBeat); var at: Int { switch self { case .key(let b): return b.at; case .mouse(let b): return b.at } } }
        let acts = (KeyTimeline.beats(presses).map(Act.key) + KeyTimeline.mouseBeats(mouse).map(Act.mouse)).enumerated().sorted { ($0.element.at, $0.offset) < ($1.element.at, $1.offset) }.map(\.element)
        for b in acts {
            while true {
                let left = began.addingTimeInterval(Double(b.at) / 1000).timeIntervalSinceNow
                if left <= 0 { break }
                if left < Self.exact { if Halt.fired { break }; continue } // sleeping wakes 2 to 6 ms late (measured 29 Dec 2026); a race is lost by 1 ms
                if cut { break }
                if Halt.rest(useconds_t(min(left - Self.exact * 0.9, 0.02) * 1_000_000)) { break }
                if left > 0.05, NSWorkspace.shared.frontmostApplication?.processIdentifier != pid { throw NativeError.failed("another app came to the front; the keys were let go") }
                lock.withLock { repeatLast(pid: pid) }
            }
            try Halt.check()
            if cut { return ["cut": true, "ms": Int(Date().timeIntervalSince(began) * 1000), "late_us": Int(late * 1_000_000)] }
            if case .mouse(let m) = b { lock.withLock { asked = Date() }; hand?.play(m); continue }
            guard case .key(let b) = b, let k = keys[b.key] else { continue }
            late = max(late, -began.addingTimeInterval(Double(b.at) / 1000).timeIntervalSinceNow)
            lock.withLock {
                asked = Date()
                if b.down { press(k, pid: pid, window: window); startWatch() } else { release(k.code, pid: pid) }
            }
        }
        return ["pressed": presses.count + mouse.count, "on_beat": screen != nil, "ms": Int(Date().timeIntervalSince(began) * 1000), "late_us": Int(late * 1_000_000)]
    }

    @discardableResult func releaseAll() -> Int {
        lock.withLock {
            let n = held.count
            for h in held.reversed() { release(h.key.code, pid: h.pid) }
            return n
        }
    }

    var count: Int { lock.withLock { held.count } }

    // MARK: Under the lock

    private var flags: CGEventFlags { held.reduce(into: CGEventFlags()) { if let m = $1.key.modifier { $0.insert(m) } } }

    private func press(_ k: Key, pid: pid_t, window: CGWindowID) {
        guard !held.contains(where: { $0.key.code == k.code && $0.pid == pid }) else { return }
        held.append(Held(key: k, pid: pid, window: window, since: Date()))
        post(k, down: true, pid: pid, window: window)
    }

    private func release(_ code: CGKeyCode, pid: pid_t) {
        guard let i = held.firstIndex(where: { $0.key.code == code && $0.pid == pid }) else { return }
        let h = held.remove(at: i)
        post(h.key, down: false, pid: pid, window: h.window)
        if held.isEmpty { watch?.cancel(); watch = nil }
    }

    private var repeated = Date.distantPast
    /// As a keyboard does it: the key pressed last comes again while it is down.
    private func repeatLast(pid: pid_t) {
        let now = Date()
        guard let last = held.last, last.pid == pid, last.key.modifier == nil, now.timeIntervalSince(last.since) > Self.repeatAfter, now.timeIntervalSince(repeated) >= Self.repeatEvery else { return }
        repeated = now
        post(last.key, down: true, again: true, pid: pid, window: last.window)
    }

    private func post(_ k: Key, down: Bool, again: Bool = false, pid: pid_t, window: CGWindowID) {
        let all = flags
        var ns = NSEvent.ModifierFlags()
        if all.contains(.maskCommand) { ns.insert(.command) }
        if all.contains(.maskControl) { ns.insert(.control) }
        if all.contains(.maskAlternate) { ns.insert(.option) }
        if all.contains(.maskShift) { ns.insert(.shift) }
        if all.contains(.maskSecondaryFn) { ns.insert(.function) }
        let chars = all.contains(.maskShift) ? k.chars.uppercased() : k.chars
        let event = NSEvent.keyEvent(with: k.modifier != nil ? .flagsChanged : down ? .keyDown : .keyUp, location: .zero, modifierFlags: ns, timestamp: ProcessInfo.processInfo.systemUptime,
                                     windowNumber: Int(window), context: nil, characters: chars, charactersIgnoringModifiers: k.plain, isARepeat: again, keyCode: k.code)?.cgEvent
            ?? CGEvent(keyboardEventSource: nil, virtualKey: k.code, keyDown: down)
        guard let event else { return }
        KeyInput.markAsKeyboard(event)
        event.flags = all
        event.setIntegerValueField(.keyboardEventAutorepeat, value: again ? 1 : 0)
        if InputRoute.useSkyLight(for: pid) { SkyLight.post(event, to: pid, keyboard: true) } else { event.postToPid(pid) }
    }

    private func startWatch() {
        guard watch == nil, !held.isEmpty else { return }
        let t = DispatchSource.makeTimerSource(queue: .global(qos: .userInitiated))
        t.schedule(deadline: .now() + 0.033, repeating: 0.033)
        t.setEventHandler { [weak self] in self?.look() }
        watch = t
        t.resume()
    }

    private func look() {
        let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
        lock.withLock {
            if let h = held.first(where: { $0.pid != front }) { release(h.key.code, pid: h.pid); return }
            if Date().timeIntervalSince(asked) > Self.forgotten { releaseAll(); return }
            if let last = held.last { repeatLast(pid: last.pid) }
        }
    }
}

extension Router {
    /// {hold: [{key, at, ms}], beat: ms that is to lie between two pictures of the screen, phase: where between them (0 to 1)}, {keydown: [...]}, {keyup: [...] | nothing = all}.
    func heldOp(_ op: String, app: ResolvedApp, req: [String: Any]) throws -> [String: Any] {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        let names = (req["keys"] as? [String])?.flatMap(KeyTimeline.split)
        if op == "keyup" { return try HeldKeys.shared.up(names, pid: app.pid) }
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == app.pid else { throw NativeError.needsFocus("keys are held only in the app in front") }
        if op == "keydown" {
            guard let names, !names.isEmpty else { throw NativeError.invalidArgs("keydown requires keys") }
            return try HeldKeys.shared.down(names, pid: app.pid)
        }
        guard let list = req["presses"] as? [[String: Any]], !list.isEmpty else { throw NativeError.invalidArgs("hold requires presses") }
        let number = { (v: Any?) in (v as? NSNumber)?.intValue ?? 0 }
        let mouse = list.prefix(2000).compactMap { p -> KeyTimeline.Mouse? in
            if let l = p["look"] as? [Any], l.count == 2 { return .init(at: number(p["at"]), ms: number(p["ms"]), look: (number(l[0]), number(l[1]))) }
            return (p["button"] as? String).map { .init(at: number(p["at"]), ms: number(p["ms"]), button: $0) }
        }
        let presses = list.prefix(2000).flatMap { p in
            KeyTimeline.split(p["key"] as? String ?? "").map { KeyTimeline.Press(key: $0, at: (p["at"] as? NSNumber)?.intValue ?? 0, ms: (p["ms"] as? NSNumber)?.intValue ?? 50) }
        }
        guard !presses.isEmpty || !mouse.isEmpty else { throw NativeError.invalidArgs("hold requires keys") }
        let beat = (req["beat"] as? NSNumber).map { (mark: $0.intValue, phase: (req["phase"] as? NSNumber)?.doubleValue ?? 0.5) }
        return try HeldKeys.shared.play(presses, mouse: mouse, pid: app.pid, beat: beat)
    }
}
