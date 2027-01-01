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
// sent almost at once (0.3 s). That never cuts the speaker off: the microphone goes on, and words that follow within a breath join what
// was sent, which the agent has only begun to think about (HUDModel.deliver). Only what cannot be taken back waits 0.9 s: deleting,
// sending, closing. Words being dictated wait for the user's own choice.
import Foundation
import os

enum VoicePause {
    static let range: ClosedRange<Double> = 1...4
    static let step = 0.5
    static let standard = 2.0
    static let quick = 0.3
    static let careful = 0.9
    /// Speech that goes on this soon after words were sent is still the same thought.
    static let breath = 1.8
    /// Not to be done on half a sentence.
    private static let weighty = #"\b(?:delete|remove|erase|trash|bin|empty|discard|send|post|publish|reply|respond|email|message|text|call|book|cancel|quit|close|shut|restart|log ?out|sign out|move|rename|replace|overwrite|undo|share|supprime\w*|efface\w*|envoie\w*|réponds|ferme\w*|quitte\w*|déplace\w*|renomme\w*|remplace\w*|borra\w*|elimina\w*|envía\w*|cierra\w*|mueve\w*|lösch\w*|send\w*|schließ\w*|verschieb\w*)\b"#
    private static let hanging: Set<String> = ["and", "or", "but", "so", "then", "the", "a", "an", "my", "your", "his", "her", "their", "our", "this", "that", "these", "those", "to", "of", "for",
        "with", "in", "on", "at", "by", "from", "into", "about", "as", "if", "when", "while", "because", "which", "who", "is", "are", "was", "be", "um", "uh", "er", "erm", "like", "also", "plus",
        "maybe", "called", "named", "saying", "says", "no", "wait", "actually", "it's", "i", "i'm", "you", "can", "could", "please", "just", "not", "all", "any", "some", "every", "each", "between", "than"]

    static func isHanging(_ word: String) -> Bool { hanging.contains(word) }
    /// Words nobody ends a request with: the speaker is thinking, so there is much more time to go on.
    private static let open: Set<String> = ["and", "or", "but", "because", "the", "a", "an", "my", "your", "our", "their", "of", "with", "from", "into", "which", "who", "whose", "if", "when", "while", "can", "could",
        "would", "should", "will", "called", "named", "saying", "um", "uh", "er", "erm", "for", "to", "about", "et", "ou", "mais", "le", "la", "les", "un", "une", "des", "de", "du", "qui", "que", "avec", "pour",
        "el", "los", "las", "una", "y", "o", "con", "para", "und", "oder", "der", "die", "das", "mit", "für"]
    static let thinking = 4.5
    static let announcing = 2.5
    /// "I want to know…": the beginning of a request.
    private static let leadIn = #"^(?!.*\b(?:what|which|where|how|who|quoi|qué|was)\b).*\b(?:i|we)(?:'d)? (?:want|need|like|would like)(?: you)?(?: to(?: (?:know|see|find|find out|do|make|have))?)?$|\bje (?:veux|voudrais)(?: (?:que tu|savoir))?$|\bquiero(?: saber| que)?$|\bich (?:möchte|will)(?: wissen)?$"#
    /// "Let's write a little note." says that something is coming, and not yet what: a note about something else was written while "It's for my neighbour …"
    /// was being said (1 Jan 2027). The same words as `announced` in src/agent/intent.js.
    private static let announced = #"^(?:(?:jarvis|hey|ok|okay|so|um|uh|and|now|please|well) )*(?:(?:let's|let us|i(?:'d| would)? (?:want|like|need)(?: you)? to|i(?:'m| am) going to|help me(?: to)?|we (?:need|have) to) (?:write|make|create|draft|compose|do|start|plan|prepare)|(?:(?:can|could|would) you |please )?(?:write|draft|compose))(?: me| us| up)* (?:a|an|another|some)(?: (?:little|short|quick|new|small|nice|friendly|proper))* (?:notes?|letter|message|e-?mail|mail|list|table|text|document|plan|invitation|card|speech|presentation|spreadsheet)$"#
    static func isOpen(_ word: String) -> Bool { open.contains(word) }
    /// "… and the sea they flow into.": the last word looks like the middle of a sentence, and is its end.
    private static let ends = #"(?:\S+ ){4,}(?:they|it|he|she|we|you|i)(?:'\w+)?(?: \w+){1,2} (?:into|from|with|for|to|about|of|in|on)$"#

    /// "Which town are we moving to?" (27 Dec 2026: held for 4.5 s): a question that asks for the thing after its last little word is whole.
    private static let asked = #"^(?:(?:and|so|ok|okay|jarvis) )*(?:what|which|who|whose|where)\b(?: \S+){2,} (?:to|for|with|from|about|of|in|on|into|at|by|like)$"#

    /// The pause for these words: short once they can stand as a request, the user's own choice otherwise and when it was set longer.
    /// `goesOn`: the words follow, within a breath, a request that was sent already.
    static func wait(for text: String, chosen: Double, goesOn: Bool = false) -> Double {
        guard chosen <= standard else { return chosen }
        let words = text.lowercased().replacingOccurrences(of: "’", with: "'").split { !($0.isLetter || $0.isNumber || $0 == "'") }.map(String.init)
        if text.last == "." || text.last == "?", words.joined(separator: " ").range(of: ends, options: .regularExpression) != nil { return min(chosen, careful) }
        if text.last == "?", words.joined(separator: " ").range(of: asked, options: .regularExpression) != nil { return min(chosen, careful) }
        if words.count >= 2, let last = words.last, open.contains(last) || words.joined(separator: " ").range(of: leadIn, options: .regularExpression) != nil { return thinking }
        guard let last = words.last, !text.hasSuffix(",") else { return chosen }
        // Words to be written down come with pauses of their own.
        let sentence = text.split(whereSeparator: { ".?!。？！".contains($0) }).last.map(String.init) ?? text
        // "Let's write a little note. It's for my neighbour Paul.": whom it is for is not yet what it says.
        let said = text.lowercased().replacingOccurrences(of: "’", with: "'").split(whereSeparator: { ".?!".contains($0) }).map { $0.split { !($0.isLetter || $0.isNumber || $0 == "'") }.joined(separator: " ") }.filter { !$0.isEmpty }
        if let what = said.last(where: { $0.range(of: #"^(?:it's|it is|this is|that's) (?:for|to) "#, options: .regularExpression) == nil }), what.range(of: announced, options: .regularExpression) != nil { return max(chosen, announcing) }
        if SpokenClauses.isDictation(text), SpokenClauses.isDictation(sentence) || !SpokenClauses.holdsRequest(sentence) { return chosen }
        let ended = text.last.map { ".?!。？！".contains($0) } == true
        // "So I am planning a party" asks for nothing yet: the request is still to come, and an answer to it would be in the way.
        guard goesOn || SpokenClauses.holdsRequest(text) else { return chosen }
        guard words.count >= 3 else { return ended ? min(chosen, careful) : chosen }
        if hanging.contains(last) { return ended ? min(chosen, careful) : chosen }
        return min(chosen, text.range(of: weighty, options: [.regularExpression, .caseInsensitive]) == nil ? quick : careful)
    }

    static func clamp(_ seconds: Double) -> Double { min(max((seconds / step).rounded() * step, range.lowerBound), range.upperBound) }
}

/// Speech onset from the microphone level (SpeechInput.rms, 0-1): a level well above the slowly tracked noise
/// floor is sound. A steady noise raises the floor within about 10 s, so it stops counting as sound.
struct SoundGate {
    private var floor: CGFloat = 0.02
    private(set) var last = Date.distantPast
    /// Since when it has been a little louder than the room. Soft speech, or a voice from across the room, never reaches `plain`: taken for silence,
    /// it was cut after every few words and the rest got lost (measured 26 Dec 2026: the room 0.01, soft speech 0.04, plain speech 0.13 and more).
    private var soft: Date?
    static let plain: CGFloat = 0.08, least: CGFloat = 0.022, softFor = 0.05
    /// The microphone has been heard above the floor in this take, so `last` measures the pause.
    var known: Bool { last != .distantPast }

    mutating func hear(_ level: CGFloat, at now: Date = Date()) {
        floor = level < floor ? level : floor + (level - floor) * 0.002
        if level > max(Self.plain, floor * 3) { last = now }
        guard level > max(Self.least, floor * 2.5) else { soft = nil; return }
        if let soft { if now.timeIntervalSince(soft) >= Self.softFor { last = now } } else { soft = now } // a click of a key is over sooner
    }
}

extension SpeechInput {
    /// Voice-mode timing (lengths and seconds only, never the words): `log stream --predicate 'category == "voice"'`.
    static let log = Logger(subsystem: "com.solomon.macpilot", category: "voice")

    static func logUtterance(_ text: String, held: Int, since lastWord: Date) {
        note(String(format: "utterance %d chars, %d held, speech ended %.2f s ago", text.count, held, Date().timeIntervalSince(lastWord)))
    }

    /// When a recording began to play in the microphone's place, for checks that count from its last word.
    static func logMicFile(_ began: Date) { note(String(format: "mic file %.3f", began.timeIntervalSince1970)) }

    /// The words so far, only into the file of a check.
    static func logHeard(_ text: String) { if CheckLog.on { note("heard \(text)") } }

    /// Scripted checks: the app itself was too busy to go on.
    static func logStall(since last: Date) { let s = Date().timeIntervalSince(last); if s > 0.3 { note(String(format: "stalled %.2f s", s)) } }
    static func logSend(_ text: String, quiet: TimeInterval, words: TimeInterval) {
        note(String(format: "send %d chars after %.2f s quiet (no new words for %.2f s)", text.count, quiet, words))
    }

    /// Scripted checks also get the lines in OPENSKYDIVE_VOICE_LOG: the unified log drops a busy process's lines.
    private static func note(_ line: String) {
        log.notice("\(line, privacy: .public)")
        CheckLog.note(line)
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
        return quiet > pause + (pause <= VoicePause.careful ? 0.5 : 1.3)
    }
}
