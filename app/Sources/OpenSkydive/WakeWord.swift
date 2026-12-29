// "Jarvis" or "Hey Jarvis": while the app is open it listens for its name and nothing else, on this Mac. ListeningCheck looks every two
// seconds whether sound really arrives and starts the listening again when it does not; waking the Mac, unlocking it and another microphone
// start it again at once. The Mac asks for the microphone only: its own dictation needs no Speech Recognition permission (measured on
// macOS 27.3), and waiting for that one, which nobody was asked for with another voice model chosen, kept the app deaf.
import AVFoundation
import AppKit

@MainActor
final class WakeWord: ObservableObject {
    static let shared = WakeWord()
    /// Called with the moment the call began, so voice input can start from there.
    var onWake: ((Date) -> Void)?
    /// The screen was locked: a conversation that is open ends too.
    var onLock: (() -> Void)?
    /// Not listening for the name now (a conversation is open).
    var busy: () -> Bool = { false }
    @Published private(set) var state = ListeningCheck.Verdict.off
    private var wanted = false
    private var ear: WakeEar?
    private var id: UUID?
    private var opened = Date.distantPast, restarted = Date.distantPast
    private var failures = 0
    private var timer: Timer?
    /// The languages the Mac's dictation offers among those wanted; nil until macOS has answered.
    private var locales: [Locale]?
    private var watching = false
    /// Without it macOS slows the timers of an app nobody looks at.
    private var activity: NSObjectProtocol?

    func set(_ on: Bool) {
        wanted = on
        if on, locales == nil { Task { locales = await WakeEar.offered(); check() } }
        timer?.invalidate()
        timer = nil
        if on {
            watch()
            activity = activity ?? ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Listening for its name")
            let t = Timer(timeInterval: 2, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.check() } }
            t.tolerance = 0.5
            RunLoop.main.add(t, forMode: .common)
            timer = t
        } else if let activity {
            ProcessInfo.processInfo.endActivity(activity)
            self.activity = nil
        }
        check()
    }

    private func check() {
        let now = Date(), scripted = Microphone.scripted != nil
        var c = ListeningCheck()
        c.wanted = wanted
        if #unavailable(macOS 26) { c.supported = false }
        c.isDeaf = ear?.isDeaf ?? false
        c.locked = !scripted && Self.screenLocked
        c.allowed = scripted || Permission.microphone.granted
        c.hasMicrophone = Microphone.available
        c.isOpen = ear != nil
        c.opened = now.timeIntervalSince(opened)
        c.restarted = now.timeIntervalSince(restarted)
        c.failures = failures
        if let ear { (c.quiet, c.zero) = ear.silence(now) }
        let verdict = c.verdict
        switch verdict {
        case .off, .unsupported, .locked, .notAllowed, .noMicrophone: close(); failures = 0
        case .waiting: break
        case .open: open()
        case .listening, .noWords:
            if c.quiet < 1, c.zero < 1, c.opened > ListeningCheck.zeros { failures = 0 }
            ear?.refresh()
        case .restart(let why): restart(why, helped: false)
        }
        if verdict == .locked, state != .locked { onLock?() }
        show(ear != nil && verdict == .open ? .listening : verdict)
    }

    private func open() {
        guard let locales else { return }
        let ear = WakeEar(locales, heard: { [weak self] at in Task { @MainActor in self?.woke(at) } },
                          first: { [weak self] sound, at in Task { @MainActor in await self?.look(sound, at) } })
        do {
            id = try Microphone.shared.add { ear.hear($0) }
            self.ear = ear
            opened = Date()
        } catch {
            if failures == 0 { ListeningLog.note("the microphone did not open: \(error.localizedDescription)") }
            restarted = Date()
            failures += 1
        }
    }

    /// The user gave it another name: the recognizers are told.
    func namesChanged() { restart("another name") }

    private func close() {
        if let id { Microphone.shared.remove(id) }
        id = nil
        ear?.close()
        ear = nil
    }

    /// A new microphone session and new recognizers. `helped`: asked for by the Mac (woke up, another microphone), so it is no failure.
    private func restart(_ why: String, helped: Bool = true) {
        guard ear != nil else { failures = helped ? 0 : failures; return check() }
        ListeningLog.note("started again: \(why)")
        restarted = Date()
        failures = helped ? 0 : failures + 1
        close()
        Microphone.shared.restart()
        open()
    }

    /// The voice model reads the first moments too (SecondEar): the Mac's dictation misses a call said very fast.
    private func look(_ sound: Data, _ at: Date) async {
        guard wanted, !busy(), await AgentClient(base: URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)")!).called(sound), !busy() else { return }
        ListeningLog.note("the second ear heard the name")
        woke(at)
    }

    private func woke(_ at: Date) {
        guard wanted, !busy(), !HearingTest.shared.took() else { return }
        ListeningLog.note("called")
        onWake?(at)
    }

    private func show(_ now: ListeningCheck.Verdict) {
        guard now != state else { return }
        if case .restart = now { return }
        state = now
        ListeningLog.note("\(now)")
    }

    /// The state in a few words, for the settings page.
    var line: String {
        switch state {
        case .off: return ""
        case .locked: return String(ui: "Paused while the screen is locked.")
        case .notAllowed: return String(ui: "It cannot hear you: allow the microphone under Permissions.")
        case .noMicrophone: return String(ui: "It cannot hear you: no microphone is connected.")
        case .unsupported: return String(ui: "Listening for its name needs macOS 26 or later.")
        case .noWords: return String(ui: "It cannot understand you yet: the Mac still has to download its speech model.")
        case .open, .waiting, .restart: return String(ui: "Starting to listen…")
        case .listening: return String(ui: "Listening now.")
        }
    }

    /// What stops a microphone without a word: sleep, another user, another input device.
    private func watch() {
        guard !watching, Microphone.scripted == nil else { return }
        watching = true
        let again: (String) -> (Notification) -> Void = { why in { [weak self] _ in MainActor.assumeIsolated { self?.restart(why) } } }
        let ws = NSWorkspace.shared.notificationCenter
        ws.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main, using: again("the Mac woke up"))
        ws.addObserver(forName: NSWorkspace.sessionDidBecomeActiveNotification, object: nil, queue: .main, using: again("this user is back"))
        DistributedNotificationCenter.default().addObserver(forName: .init("com.apple.screenIsUnlocked"), object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.check() }
        }
        Microphone.onDefaultChange { [weak self] in self?.restart("another microphone") }
    }

    /// Asked each time and never remembered, so a missed notice cannot leave it deaf. Nobody can give orders to a locked Mac.
    private static var screenLocked: Bool { (CGSessionCopyCurrentDictionary() as? [String: Any])?["CGSSessionScreenIsLocked"] as? Bool ?? false }
}

/// What the listening did, with the time (listening.log in the state folder): never what was said.
enum ListeningLog {
    private static let file = StateDir.url.appendingPathComponent("listening.log")
    private static let most = 64_000

    static func note(_ line: String) {
        NSLog("Jarvis: listening: \(line)")
        CheckLog.note("ear \(line)")
        let old = (try? Data(contentsOf: file)) ?? Data()
        let kept = old.count > most ? old.suffix(most / 2) : old
        try? (kept + Data("\(ISO8601DateFormatter().string(from: Date())) \(line)\n".utf8)).write(to: file, options: .atomic)
    }
}
