// Voice input that works out the language by itself: Apple's on-device dictation hears the speech in each of the user's
// languages at once, and the one that is surest of its words is kept. Measured 2026-12-25 with English and French
// sentences: the right language is 0.70 to 0.99 sure, the wrong one 0.16 to 0.33. The words shown while the user still
// speaks are those of the language spoken last; a pause settles which one it was.
import AVFoundation

@available(macOS 26, *)
final class MultiASR: StreamingRecognizer, @unchecked Sendable {
    private struct Heard {
        var finals: [(text: String, sure: Double)] = []
        var partial = ""
        var length: Int { finals.reduce(0) { $0 + $1.text.count } }
        /// How sure the recognizer is of what it finalized, longer pieces counting more.
        var sure: Double { length == 0 ? 0 : finals.reduce(0) { $0 + $1.sure * Double($1.text.count) } / Double(length) }
        var text: String { SpeechInput.join(finals.map(\.text) + (partial.isEmpty ? [] : [partial])) }
    }

    /// The language of the last words that were sure, first shown for the next ones.
    nonisolated(unsafe) private static var last: String?

    private let lock = NSLock()
    private var ears: [AppleASR] = []
    private var heard: [Heard]
    private let names: [String]
    private var leader = 0
    private var open: Set<Int>
    private var over = false
    /// Seconds of audio so far, and how much of it is settled: a slow language's results for that part come too late.
    private var heardFor = 0.0, settled = 0.0
    /// Pauses so far, the last one settled, and the languages still busy with the current one.
    private var cuts = 0, done = 0, waiting = 0
    private let onPartial: (String) -> Void
    private let onUtterance: (String) -> Void
    private let onFinished: () -> Void
    private let onError: (String) -> Void

    init(locales: [Locale], vocabulary: [String], onPartial: @escaping (String) -> Void, onUtterance: @escaping (String) -> Void,
         onFinished: @escaping () -> Void, onError: @escaping (String) -> Void) {
        self.onPartial = onPartial
        self.onUtterance = onUtterance
        self.onFinished = onFinished
        self.onError = onError
        names = locales.map(\.identifier)
        heard = locales.map { _ in Heard() }
        open = Set(locales.indices)
        leader = Self.last.flatMap { names.firstIndex(of: $0) } ?? 0
        ears = locales.enumerated().map { i, locale in
            AppleASR(locale: locale, vocabulary: vocabulary, onPartial: { _ in }, onUtterance: { _ in },
                     onFinished: { [weak self] in self?.ended(i, nil) }, onError: { [weak self] in self?.ended(i, $0) },
                     onScored: { [weak self] in $3 ? self?.final(i, $0, $1, end: $2) : self?.partial(i, $0, end: $2) })
        }
    }

    func append(_ buffer: AVAudioPCMBuffer) {
        lock.withLock { heardFor += Double(buffer.frameLength) / buffer.format.sampleRate }
        for ear in ears { ear.append(buffer) }
    }

    private func partial(_ i: Int, _ text: String, end: Double) {
        let shown: String? = lock.withLock {
            if end.isFinite, end <= settled + 0.05 { return nil }
            heard[i].partial = text
            return i == leader ? heard[i].text : nil
        }
        if let shown { onPartial(shown) }
    }

    private func final(_ i: Int, _ text: String, _ sure: Double, end: Double) {
        let shown: String? = lock.withLock {
            if end.isFinite, end <= settled + 0.05 { heard[i].partial = ""; return nil }
            heard[i].finals.append((text, sure))
            heard[i].partial = ""
            let was = leader
            // Clearly the other language already: show its words now rather than at the pause.
            if i != leader, heard[leader].length > 0, heard[leader].sure < 0.45, heard[i].sure > heard[leader].sure + 0.2 { leader = i }
            return i == leader || was != leader ? heard[leader].text : nil
        }
        if let shown { onPartial(shown) }
    }

    /// A pause: every language settles what it heard, and the surest one is the utterance. A slow language is not waited for.
    func cut() {
        let (id, upTo) = lock.withLock { cuts += 1; waiting = ears.count; return (cuts, heardFor) }
        for ear in ears {
            Task { [weak self] in
                await ear.settle()
                try? await Task.sleep(nanoseconds: 60_000_000) // the last results follow the call by a moment
                guard let self, self.lock.withLock({ self.waiting -= 1; return self.cuts == id && self.waiting == 0 }) else { return }
                self.settle(upTo: upTo, cut: id)
            }
        }
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: Self.patience)
            self?.settle(upTo: upTo, cut: id)
        }
    }

    private static let patience: UInt64 = 450_000_000

    /// The take was sent as it stood: what the languages still say about it comes too late.
    func flushed() {
        lock.withLock { done = cuts; settled = heardFor; for i in heard.indices { heard[i] = Heard() } }
    }

    /// The Mac's first language wins a near tie: some models write another language's words down quite well.
    private static let home = 0.1

    private func settle(upTo: Double, cut: Int? = nil) {
        let said: String? = lock.withLock {
            if let cut {
                guard cut > done else { return nil }
                // Only unsure words so far while another language is still at it: that one may be the right one.
                if waiting > 0, heard.contains(where: { $0.length == 0 && !$0.partial.isEmpty }), !heard.contains(where: { $0.sure > 0.6 }) { return nil }
                done = cut
            }
            let longest = heard.map(\.length).max() ?? 0
            guard longest > 0 else { return nil }
            settled = max(settled, upTo)
            let score = heard.enumerated().map { i, h in h.sure * (Double(h.length) / Double(longest)).squareRoot() + (i == 0 && h.length > 0 ? Self.home : 0) }
            let best = score.indices.max { score[$0] < score[$1] } ?? leader
            NSLog("Jarvis: heard as %@", zip(names, score).map { "\($0) \(String(format: "%.2f", $1))" }.joined(separator: ", "))
            leader = best
            if score[best] > 0.5 { Self.last = names[best] }
            let text = SpeechInput.join(heard[best].finals.map(\.text))
            for i in heard.indices { heard[i] = Heard() }
            return text
        }
        if let said, !said.isEmpty { onUtterance(said) }
    }

    func finish() { for ear in ears { ear.finish() } }

    func cancel() {
        lock.withLock { over = true }
        for ear in ears { ear.cancel() }
    }

    private func ended(_ i: Int, _ error: String?) {
        let (last, failed) = lock.withLock { open.remove(i); return (open.isEmpty && !over, error != nil && heard.allSatisfy { $0.length == 0 }) }
        guard last else { return }
        settle(upTo: .infinity)
        if failed, let error { onError(error) } else { onFinished() }
    }
}
