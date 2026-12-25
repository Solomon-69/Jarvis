// When voice mode sends what was heard (issue #49). Recognizers end an utterance at a short pause of their own
// (a local model after 0.5 to 1 s, Apple dictation even at a comma), which is
// shorter than a speaker thinking mid-instruction. So in voice mode their utterances are joined, and the joined
// text is sent once the speaker has been quiet for the user's "Send after a pause of" (2 s by default, 1-4 s in
// Settings > Voice) and the recognizer has finalized what it heard (no live partial). Quiet is measured from the
// microphone: the last sound above the room's noise floor (SoundGate). Recognizer timing is no measure of it: a
// cloud recognizer shows the first word after a pause half a second late, a local model decodes a second behind,
// and an offline model sends no partials at all. Only when the level is unknown does the last new word stand in.
// Punctuation is not used: recognizers put a full stop on a half sentence cut at a pause, and leave it off a
// finished command. The words are: a request that does not end in the middle of a thought ("… and", "… to the") is
// sent after 0.9 s. If the speaker does go on, the rest joins the task in progress as a correction.
import Foundation
import os

enum VoicePause {
    static let range: ClosedRange<Double> = 1...4
    static let step = 0.5
    static let standard = 2.0
    static let quick = 0.9
    private static let hanging: Set<String> = ["and", "or", "but", "so", "then", "the", "a", "an", "my", "your", "his", "her", "their", "our", "this", "that", "these", "those", "to", "of", "for",
        "with", "in", "on", "at", "by", "from", "into", "about", "as", "if", "when", "while", "because", "which", "who", "is", "are", "was", "be", "um", "uh", "er", "erm", "like", "also", "plus",
        "maybe", "called", "named", "saying", "says", "no", "wait", "actually", "it's", "i", "i'm", "you", "can", "could", "please", "just", "not", "all", "any", "some", "every", "each", "between", "than"]

    static func isHanging(_ word: String) -> Bool { hanging.contains(word) }
    /// Words nobody ends a request with: the speaker is thinking, so there is much more time to go on.
    private static let open: Set<String> = ["and", "or", "but", "because", "the", "a", "an", "my", "your", "our", "their", "of", "with", "from", "into", "which", "who", "whose", "if", "when", "while", "can", "could",
        "would", "should", "will", "called", "named", "saying", "um", "uh", "er", "erm", "for", "to", "about", "et", "ou", "mais", "le", "la", "les", "un", "une", "des", "de", "du", "qui", "que", "avec", "pour",
        "el", "los", "las", "una", "y", "o", "con", "para", "und", "oder", "der", "die", "das", "mit", "für"]
    static let thinking = 4.5
    static func isOpen(_ word: String) -> Bool { open.contains(word) }

    /// The pause for these words: short once they can stand as a request, the user's own choice otherwise and when it was set longer.
    static func wait(for text: String, chosen: Double) -> Double {
        guard chosen <= standard else { return chosen }
        let words = text.lowercased().replacingOccurrences(of: "’", with: "'").split { !($0.isLetter || $0.isNumber || $0 == "'") }.map(String.init)
        if words.count >= 2, let last = words.last, open.contains(last) { return thinking }
        guard words.count >= 3, let last = words.last, !hanging.contains(last), !text.hasSuffix(",") else { return chosen }
        return min(chosen, quick)
    }

    static func clamp(_ seconds: Double) -> Double { min(max((seconds / step).rounded() * step, range.lowerBound), range.upperBound) }
}

/// Speech onset from the microphone level (SpeechInput.rms, 0-1): a level well above the slowly tracked noise
/// floor is sound. A steady noise raises the floor within about 10 s, so it stops counting as sound.
struct SoundGate {
    private var floor: CGFloat = 0.02
    private(set) var last = Date.distantPast
    /// The microphone has been heard above the floor in this take, so `last` measures the pause.
    var known: Bool { last != .distantPast }

    mutating func hear(_ level: CGFloat, at now: Date = Date()) {
        floor = level < floor ? level : floor + (level - floor) * 0.002
        if level > max(0.08, floor * 3) { last = now }
    }
}

extension SpeechInput {
    /// Voice-mode timing (lengths and seconds only, never the words): `log stream --predicate 'category == "voice"'`.
    static let log = Logger(subsystem: "com.solomon.macpilot", category: "voice")

    static func logUtterance(_ text: String, held: Int, since lastWord: Date) {
        note(String(format: "utterance %d chars, %d held, speech ended %.2f s ago", text.count, held, Date().timeIntervalSince(lastWord)))
    }

    static func logSend(_ text: String, quiet: TimeInterval, words: TimeInterval) {
        note(String(format: "send %d chars after %.2f s quiet (no new words for %.2f s)", text.count, quiet, words))
    }

    /// Scripted checks also get the lines in OPENSKYDIVE_VOICE_LOG: the unified log drops a busy process's lines.
    private static func note(_ line: String) {
        log.notice("\(line, privacy: .public)")
        guard let path = ProcessInfo.processInfo.environment["OPENSKYDIVE_VOICE_LOG"],
              let file = FileHandle(forWritingAtPath: path) ?? (FileManager.default.createFile(atPath: path, contents: nil) ? FileHandle(forWritingAtPath: path) : nil) else { return }
        file.seekToEndOfFile()
        file.write(Data("\(ISO8601DateFormatter().string(from: Date())) \(line)\n".utf8))
        try? file.close()
    }

    /// When the speech of an utterance that came without partials ended: the last sound the microphone heard
    /// after the previous word, or now when no level is known.
    func speechEnd(after previous: Date) -> Date { sound.last > previous ? min(sound.last, Date()) : Date() }

    /// The partial an offline local model shows while the user speaks (src/voice/worker.js): speech, no words yet.
    static let speaking = "…"

    /// Joins segments: a space between two Latin words or numbers, nothing between Chinese ones.
    nonisolated static func join(_ parts: [String]) -> String {
        parts.reduce("") { acc, next in
            guard let a = acc.last, let b = next.first else { return acc + next }
            let latin: (Character) -> Bool = { $0.isASCII && ($0.isLetter || $0.isNumber || ",.?!;:".contains($0)) }
            return acc + (latin(a) && latin(b) ? " " : "") + next
        }
    }

    /// Whether the joined text is sent now. `quiet`: seconds the speaker has been quiet; `segment`: the live partial.
    /// Apple dictation is asked to finalize at 0.7 s and may never do it, so its partial is sent 1.3 s later.
    /// A recognizer with its own endpoint (`endpointed`) always finalizes; its partial is waited for, unless it
    /// stopped changing for 4 s more (a stuck stream), and never while it is only the speaking placeholder.
    static func deliversNow(segment: String, quiet: TimeInterval, pause: TimeInterval, endpointed: Bool) -> Bool {
        guard quiet > pause else { return false }
        if segment.isEmpty { return true }
        if endpointed { return segment != speaking && quiet > pause + 4 }
        return quiet > pause + (pause <= VoicePause.quick ? 0.5 : 1.3)
    }
}
