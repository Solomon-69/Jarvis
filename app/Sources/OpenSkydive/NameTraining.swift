// A name the user typed is learned in about a minute: every voice of this Mac says it, fast and slowly, high and low, and both recognizers write down
// what they hear. What they write at the place of the name are its spellings. Nothing is played aloud and no microphone is open.
import AVFoundation
import AppKit

@available(macOS 26, *)
@MainActor
final class NameTraining: ObservableObject {
    static let shared = NameTraining()
    enum State: Equatable { case idle, learning(Double), done(heard: Int, of: Int), failed }
    @Published private(set) var state = State.idle
    private var task: Task<Void, Never>?

    /// Said around the name: the words after it show where it ends.
    private static let lines: [(before: String, after: String, end: String)] = [
        ("Hey ", ", open Safari.", "open"), ("", ", what time is it?", "what"), ("Hey ", ", play some music.", "play"), ("", ", open my notes.", "open"),
    ]
    private static let workers = 4, rounds = 3
    /// Rate and pitch of each round.
    private static let ways: [(Float, Float)] = [(0.5, 1), (0.57, 1.12), (0.44, 0.9)]

    /// Uses the name from now on, and learns its spellings beside that.
    func learn(_ name: String) {
        task?.cancel()
        OwnName.current = OwnName(name: name)
        WakeWord.shared.namesChanged()
        state = .learning(0)
        task = Task { [weak self] in await self?.run(name) }
    }

    func forget() {
        task?.cancel()
        OwnName.current = nil
        WakeWord.shared.namesChanged()
        state = .idle
    }

    private func run(_ name: String) async {
        let clips = Self.clips(name), locales = await WakeEar.offered()
        guard !clips.isEmpty, let locale = locales.first else { state = .failed; return }
        var next = 0, over = 0, found: [String] = []
        await withTaskGroup(of: [String].self) { group in
            func add() { if next < clips.count, !Task.isCancelled { let c = clips[next]; next += 1; group.addTask { await Self.hear(c, name, locale) } } }
            for _ in 0..<Self.workers { add() }
            for await heard in group { found += heard; over += 1; if !Task.isCancelled { state = .learning(Double(over) / Double(clips.count)) }; add() }
        }
        guard !Task.isCancelled else { return }
        guard !found.isEmpty else { state = .failed; return }
        let own = NameSpellings.sort(found, name: name) { NSSpellChecker.shared.checkSpelling(of: $0, startingAt: 0, language: "en", wrap: false, inSpellDocumentWithTag: 0, wordCount: nil).location == NSNotFound }
        OwnName.current = own
        WakeWord.shared.namesChanged()
        let known = Set(([own.name] + own.alike + own.greeted).map(NameSpellings.plain))
        state = .done(heard: found.filter { known.contains(NameSpellings.plain($0)) }.count, of: found.count)
    }

    struct Clip: Sendable { let text: String, end: String, voice: String, rate: Float, pitch: Float }

    /// Every English voice in several ways, and one voice of each other language: that is how the name sounds with an accent.
    static func clips(_ name: String) -> [Clip] {
        let all = AVSpeechSynthesisVoice.speechVoices().filter { !$0.voiceTraits.contains(.isNoveltyVoice) && !$0.voiceTraits.contains(.isPersonalVoice) }
        let english = all.filter { $0.language.hasPrefix("en") }, others = Dictionary(grouping: all.filter { !$0.language.hasPrefix("en") }) { String($0.language.prefix(2)) }.values.compactMap(\.first).sorted { $0.language < $1.language }
        var made: [Clip] = []
        for round in 0..<rounds {
            for (i, v) in (english + (round == 0 ? others : [])).enumerated() {
                let l = lines[(i + round) % lines.count], w = ways[round]
                made.append(Clip(text: l.before + name + l.after, end: l.end, voice: v.identifier, rate: w.0, pitch: w.1))
            }
        }
        return made
    }

    /// What both recognizers write for the name in this clip.
    nonisolated private static func hear(_ c: Clip, _ name: String, _ locale: Locale) async -> [String] {
        let sound = await SpokenClip.make(c)
        guard !sound.isEmpty else { return [] }
        async let mac = read(sound, name, locale)
        let client = await AgentClient(base: URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)")!)
        let second = await client.reads(SpokenClip.wire(sound))
        return [await mac, second].compactMap { NameSpellings.name(in: $0, before: c.end) }
    }

    nonisolated private static func read(_ sound: [AVAudioPCMBuffer], _ name: String, _ locale: Locale) async -> String {
        final class Words: @unchecked Sendable { let lock = NSLock(); var text = "", over = false }
        let w = Words()
        return await withCheckedContinuation { done in
            let end: @Sendable () -> Void = { if let t: String = w.lock.withLock({ if w.over { return nil }; w.over = true; return w.text }) { done.resume(returning: t) } }
            let r = AppleASR(locale: locale, vocabulary: ["Hey \(name)", name], onPartial: { _ in }, onUtterance: { t in w.lock.withLock { w.text += (w.text.isEmpty ? "" : " ") + t } }, onFinished: end, onError: { _ in end() })
            for b in sound { r.append(b) }
            r.finish()
            Task { try? await Task.sleep(for: .seconds(12)); end(); r.cancel() }
        }
    }
}

/// Sound of a voice of this Mac as data; nothing is played.
enum SpokenClip {
    @available(macOS 26, *)
    @MainActor static func make(_ c: NameTraining.Clip) async -> [AVAudioPCMBuffer] {
        let u = AVSpeechUtterance(string: c.text), s = AVSpeechSynthesizer()
        u.voice = AVSpeechSynthesisVoice(identifier: c.voice)
        u.rate = c.rate
        u.pitchMultiplier = c.pitch
        final class Got: @unchecked Sendable { let lock = NSLock(); var all: [AVAudioPCMBuffer] = [], last = Date() }
        let got = Got(), began = Date()
        s.write(u) { b in
            guard let p = b as? AVAudioPCMBuffer, p.frameLength > 0 else { return }
            got.lock.withLock { got.all.append(p); got.last = Date() }
        }
        // The end is not told by every voice: it is there when nothing more has come for a moment (the sound is made far faster than it lasts).
        while Date().timeIntervalSince(began) < 6, !Task.isCancelled {
            try? await Task.sleep(for: .milliseconds(40))
            if got.lock.withLock({ !got.all.isEmpty && Date().timeIntervalSince(got.last) > 0.25 }) { break }
        }
        return withExtendedLifetime(s) { got.lock.withLock { got.all } }
    }

    /// The same as the service wants it: 16 bit, 16 kHz, one channel.
    static func wire(_ sound: [AVAudioPCMBuffer]) -> Data { let e = SecondEar(); e.begin(sound); return e.everything }
}
