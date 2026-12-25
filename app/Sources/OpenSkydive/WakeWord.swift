// "Hey Jarvis": while the app rests it listens for its name and nothing else, on this Mac, with the same on-device
// dictation as voice input. The recognizer is fed only while somebody makes a sound, so a quiet room costs next to
// nothing. The name counts only at the start of what is said after a pause, so talking about the app does not wake it.
import AVFoundation
import Foundation

/// The wake phrase in a line of recognized speech.
enum WakePhrase {
    static let name = "Jarvis"
    private static let names = "jarvis|jervis|jarvi|jarves|jarvus|javis|jarviss|garvis|charvis"
    private static let calls = "hey|hay|hi|hello|ok|okay|yo|ey|ay|eh|hé|et|oye|salut|dis|a|play"
    private static let start = try! NSRegularExpression(pattern: "^\\W*(?:(?:um|uh|euh)\\W+)?(?:(?:\(calls))\\W+){1,2}(?:\(names))\\b\\W*", options: .caseInsensitive)
    private static let bare = try! NSRegularExpression(pattern: "^\\W*(?:\(names))\\b\\W*", options: .caseInsensitive)

    /// Somebody calls the app: the greeting and the name open the line.
    static func calls(in text: String) -> Bool { start.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil }

    /// The line without the call (or the bare name) in front of it.
    static func strip(_ text: String) -> String {
        for re in [start, bare] {
            if let m = re.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)), let r = Range(m.range, in: text) { return String(text[r.upperBound...]) }
        }
        return text
    }

    /// What ends a conversation: "thanks", "that's all", "never mind".
    static func endsConversation(_ text: String) -> Bool {
        let ends = "thanks|thank you|thanks a lot|thank you very much|that's all|that's it|that is all|that will be all|never mind|nevermind|forget it|stop listening|go away|goodbye|bye|merci|merci beaucoup|c'est tout|c'est bon|laisse tomber|au revoir|gracias|muchas gracias|eso es todo|nada mas|adios"
        let around = "ok|okay|great|perfect|cool|no|super|for now|\(name.lowercased())"
        return plain(text).range(of: "^(?:(?:\(around)) )*(?:\(ends))(?: (?:\(ends)|\(around)))*$", options: .regularExpression) != nil
    }

    /// What stops the task in progress: "stop", "cancel that".
    static func stops(_ text: String) -> Bool {
        plain(text).range(of: "^(?:(?:ok|okay|no|wait|please) )?(?:stop|stop it|stop that|stop now|cancel|cancel it|cancel that|abort|arrete|arrete toi|annule|para|detente|cancela)(?: please| \(name.lowercased()))?$", options: .regularExpression) != nil
    }

    private static func plain(_ text: String) -> String {
        strip(text).folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).replacingOccurrences(of: "’", with: "'")
            .components(separatedBy: CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "'")).inverted).filter { !$0.isEmpty }.joined(separator: " ")
    }
}

@MainActor
final class WakeWord {
    /// Called with the moment the call began, so voice input can start from there.
    var onWake: ((Date) -> Void)?
    /// Not listening for the name now (a conversation is open).
    var busy: () -> Bool = { false }
    private var ear: Ear?
    private var id: UUID?
    private var retry: Timer?
    private(set) var on = false

    /// Listens as soon as the Mac allows the microphone and speech recognition; never asks for them itself.
    func set(_ wanted: Bool) {
        on = wanted
        retry?.invalidate()
        retry = nil
        if !wanted { return close() }
        open()
        let t = Timer(timeInterval: 5, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.open() } }
        t.tolerance = 2
        RunLoop.main.add(t, forMode: .common)
        retry = t
    }

    private func open() {
        guard on, ear == nil, Microphone.available, Self.allowed else { return }
        guard #available(macOS 26, *) else { return }
        let ear = Ear(heard: { [weak self] at in Task { @MainActor in self?.woke(at) } }, failed: { [weak self] why in
            Task { @MainActor in NSLog("Jarvis: wake word stopped: \(why)"); self?.close() } // the timer opens it again
        })
        do { id = try Microphone.shared.add { ear.hear($0) }; self.ear = ear; NSLog("Jarvis: listening for the wake word") } catch { NSLog("Jarvis: wake word: \(error.localizedDescription)") }
    }

    private func close() {
        if let id { Microphone.shared.remove(id) }
        id = nil
        ear?.close()
        ear = nil
    }

    private func woke(_ at: Date) {
        guard on, !busy() else { return }
        NSLog("Jarvis: called")
        onWake?(at)
    }

    private static var allowed: Bool { Microphone.scripted != nil || Permissions.voiceGranted }

    /// Works on the audio thread: decides when there is sound, and feeds the recognizer only then.
    private final class Ear: @unchecked Sendable {
        private static let hold: TimeInterval = 0.6, lead = 0.5
        private let heard: (Date) -> Void
        private let failed: (String) -> Void
        private let lock = NSLock()
        private var recognizers: [StreamingRecognizer] = []
        private var born = Date()
        private var floor: CGFloat = 0.01
        private var loud = Date.distantPast
        private var onset: Date?
        private var before: [(Date, AVAudioPCMBuffer)] = []
        private var called = false

        init(heard: @escaping (Date) -> Void, failed: @escaping (String) -> Void) {
            self.heard = heard
            self.failed = failed
        }

        func hear(_ buffer: AVAudioPCMBuffer) {
            let level = SpeechInput.rms(buffer), now = Date()
            lock.lock()
            defer { lock.unlock() }
            floor = level < floor ? level : floor + (level - floor) * 0.002
            if level > max(0.03, floor * 2.5) { loud = now }
            if now.timeIntervalSince(loud) < Self.hold {
                if onset == nil {
                    onset = now
                    called = false
                    renew()
                    for (_, b) in before { for r in recognizers { r.append(b) } }
                    before.removeAll()
                }
                for r in recognizers { r.append(buffer) }
            } else {
                if onset != nil { onset = nil; for r in recognizers { r.cut() } }
                before.append((now, buffer))
                while let first = before.first, now.timeIntervalSince(first.0) > Self.lead { before.removeFirst() }
            }
        }

        /// English, and the Mac's other main language: with a French accent the English model hears "déjà vu", the French one "Et Jarvis".
        private static let locales: [Locale] = {
            let english = Locale(identifier: "en-US"), mine = SpeechLanguage.locales(for: SpeechLanguage.automatic)
            return [english] + mine.filter { $0.language.languageCode != english.language.languageCode }.prefix(1)
        }()

        /// The recognizers, fresh ones every ten minutes: a session that never ends grows.
        private func renew() {
            if !recognizers.isEmpty, Date().timeIntervalSince(born) < 600 { return }
            guard #available(macOS 26, *) else { return }
            for r in recognizers { r.cancel() }
            born = Date()
            let check: (String) -> Void = { [weak self] in self?.check($0) }
            recognizers = Self.locales.map {
                AppleASR(locale: $0, vocabulary: ["Hey \(WakePhrase.name)", WakePhrase.name], onPartial: check, onUtterance: check,
                         onFinished: {}, onError: { [weak self] in self?.failed($0) })
            }
        }

        private func check(_ text: String) {
            guard WakePhrase.calls(in: text) else { return }
            let at: Date? = lock.withLock {
                guard !called else { return nil }
                called = true
                return (onset ?? loud).addingTimeInterval(-Self.lead)
            }
            if let at { heard(at) }
        }

        func close() { lock.withLock { for r in recognizers { r.cancel() }; recognizers = [] } }
    }
}
