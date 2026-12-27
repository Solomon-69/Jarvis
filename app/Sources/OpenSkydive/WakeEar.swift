// Hears the name in the sound of the microphone (WakeWord). The recognizers are fed only while somebody makes a sound, so a quiet room
// costs next to nothing. They are replaced while it is quiet, before they grow old, and when sound goes in and no word ever comes out.
import AVFoundation

/// Works on the audio thread.
final class WakeEar: @unchecked Sendable {
    private static let hold: TimeInterval = 0.6, lead = 0.5
    /// A used recognizer grows, and any may go stale: seconds before it is replaced.
    private static let slowest: TimeInterval = 300
    private static let usedLife: TimeInterval = 600, life: TimeInterval = 1800
    private let heard: (Date) -> Void
    /// The first moments of a stretch of sound, for the second pair of ears, and when it began.
    private let first: (Data, Date) -> Void
    private let second = SecondEar()
    private let locales: [Locale]
    private let lock = NSLock()
    private var recognizers: [StreamingRecognizer] = []
    private var generation = 0
    private var born = Date.distantPast
    private var used = false, broken = false
    /// Failures since the last word: each new try waits longer.
    private var failures = 0
    private var floor: CGFloat = 0.01
    private var loud = Date.distantPast
    private var onset: Date?
    private var before: [(Date, AVAudioPCMBuffer)] = []
    /// One call per stretch of sound; in sound that never ends, once the words of the last call are gone.
    private var called = Date.distantPast
    private var lastBuffer = Date(), lastSound = Date()
    /// Stretches of sound in a row that gave no word at all.
    private var wordless = 0, words = false

    init(_ locales: [Locale], heard: @escaping (Date) -> Void, first: @escaping (Data, Date) -> Void = { _, _ in }) {
        self.locales = locales
        self.heard = heard
        self.first = first
        lock.withLock { renew() }
    }

    /// Seconds since sound data last came, and since it was more than perfect silence.
    func silence(_ now: Date) -> (TimeInterval, TimeInterval) {
        lock.withLock { (now.timeIntervalSince(lastBuffer), now.timeIntervalSince(lastSound)) }
    }

    /// No recognizer is left to understand anything.
    var isDeaf: Bool { lock.withLock { recognizers.isEmpty } }

    func hear(_ buffer: AVAudioPCMBuffer) {
        let level = SpeechInput.rms(buffer), now = Date()
        lock.lock()
        defer { lock.unlock() }
        lastBuffer = now
        if level > 0 { lastSound = now }
        floor = level < floor ? level : floor + (level - floor) * 0.002
        // Music or a fan lifts the floor; a voice over it still has to count.
        if level > max(0.022, min(floor * 2.5, floor + 0.06)) { loud = now } // soft speech is about 0.04, the quiet room 0.01 (SoundGate)
        if now.timeIntervalSince(loud) < Self.hold {
            if onset == nil {
                onset = now
                words = false
                used = true
                for (_, b) in before { for r in recognizers { r.append(b) } }
                second.begin(before.map(\.1))
                before.removeAll()
            }
            for r in recognizers { r.append(buffer) }
            if let sound = second.hear(buffer), let onset { tell(sound, onset) }
        } else {
            if let began = onset {
                onset = nil
                for r in recognizers { r.cut() }
                if let sound = second.end() { tell(sound, began) }
                if words { wordless = 0 } else if loud.timeIntervalSince(began) > 0.8 { wordless += 1 }
            }
            before.append((now, buffer))
            while let first = before.first, now.timeIntervalSince(first.0) > Self.lead { before.removeFirst() }
        }
    }

    /// Under the lock. Not when the name was just heard anyway.
    private func tell(_ sound: Data, _ began: Date) {
        if called < began { first(sound, began.addingTimeInterval(-Self.lead)) }
    }

    /// Called every two seconds: replaces the recognizers in a quiet moment, or in the middle of sound that never ends.
    func refresh() {
        lock.lock()
        defer { lock.unlock() }
        let age = Date().timeIntervalSince(born), quiet = Date().timeIntervalSince(loud) > 3
        let old = age > (used ? Self.usedLife : Self.life), deaf = wordless >= 3 && age > 60
        let again = broken && age > min(Self.slowest, 5 * pow(2, Double(failures)))
        if (quiet && (old || deaf || again)) || (again && recognizers.isEmpty) || (age > 2 * Self.usedLife && used) { renew() }
    }

    /// English, and the Mac's other main language: with a French accent the English model hears "déjà vu", the French one "Et Jarvis".
    /// Only those the Mac's dictation offers: one it does not know would fail again and again.
    static func offered() async -> [Locale] {
        guard #available(macOS 26, *) else { return [] }
        let english = Locale(identifier: "en-US"), mine = SpeechLanguage.locales(for: SpeechLanguage.automatic)
        var offered: [Locale] = []
        for l in [english] + mine.filter({ $0.language.languageCode != english.language.languageCode }).prefix(1) {
            if let known = await AppleASR.supportedLocale(for: l) { offered.append(known) }
        }
        return offered
    }

    /// Under the lock.
    private func renew() {
        guard #available(macOS 26, *) else { return }
        for r in recognizers { r.cancel() }
        generation += 1
        born = Date(); used = false; broken = false; wordless = 0
        let mine = generation
        recognizers = locales.map { locale in
            let me = Slot()
            let check: (String) -> Void = { [weak self] in self?.check($0, mine, me, over: false) }, end: (String) -> Void = { [weak self] in self?.check($0, mine, me, over: true) }
            let r = AppleASR(locale: locale, vocabulary: ["Hey \(WakePhrase.name)", WakePhrase.name], onPartial: check, onUtterance: end, onFinished: {},
                             onError: { [weak self] _ in self?.lost(me, locale, mine) })
            me.recognizer = r
            return r
        }
    }

    private final class Slot: @unchecked Sendable { weak var recognizer: AnyObject?
        /// The calls in this line that have been answered. A recognizer says the whole line again and again, with and without the name.
        var answered = 0
    }

    /// One recognizer gave up: the others go on, and all are made anew after a while.
    private func lost(_ slot: Slot, _ locale: Locale, _ from: Int) {
        lock.withLock {
            guard from == generation else { return }
            recognizers.removeAll { $0 === slot.recognizer }
            broken = true
            failures += 1
        }
        ListeningLog.note("the recognizer for \(locale.identifier) stopped")
    }

    private func check(_ text: String, _ from: Int, _ slot: Slot, over: Bool) {
        let count = WakePhrase.callCount(in: text), now = Date()
        let at: Date? = lock.withLock {
            guard from == generation else { return nil }
            words = true
            failures = 0
            let isNew = count > slot.answered
            slot.answered = over ? 0 : max(count, slot.answered)
            guard isNew, now.timeIntervalSince(called) > 4 else { return nil } // the other language hears the same call a little later
            called = now
            // In a room that is never quiet the sound began long before the call.
            return max((onset ?? loud).addingTimeInterval(-Self.lead), now.addingTimeInterval(-4))
        }
        if let at { heard(at) }
    }

    func close() { lock.withLock { generation += 1; for r in recognizers { r.cancel() }; recognizers = [] } }
}
