// Acting while the user is still talking. "Open Safari and search for flights and turn the volume down" is three requests: each one is
// sent the moment the next one begins, so the first is done while the last is still being said. A request is only cut off where the next
// begins with a word that asks for something, and never inside words the user dictates ("make a note saying buy milk and call mum").
import Foundation

enum SpokenClauses {
    struct Cut: Equatable {
        let clause: String
        /// Words of the text used up: the clause and what joins it to the next.
        let words: Int
        /// The word the next request begins with.
        let next: String
    }

    private static let joins: Set<String> = ["and", "then", "also", "et", "puis", "ensuite", "y", "luego", "und", "dann"]
    private static let polite: Set<String> = ["please", "just", "now", "can", "could", "you", "me", "also", "then", "hey", "jarvis", "ok", "okay", "so", "um", "uh"]
    private static let verbs: Set<String> = [
        "open", "close", "quit", "find", "search", "look", "google", "make", "create", "write", "draft", "add", "put", "move", "rename", "sort", "tidy", "clean", "copy", "set", "turn",
        "switch", "play", "pause", "stop", "start", "launch", "check", "read", "list", "count", "compare", "summarise", "summarize", "translate", "book", "remind", "tell", "show", "give",
        "download", "scroll", "click", "press", "type", "go", "mute", "unmute", "minimise", "minimize", "resize", "take", "work", "calculate", "delete", "remove", "save", "send", "email", "what's",
        "ouvre", "ferme", "cherche", "trouve", "mets", "crée", "écris", "ajoute", "supprime", "déplace", "renomme", "range", "copie", "lis", "montre", "dis", "lance", "arrête", "baisse", "augmente",
        "abre", "cierra", "busca", "encuentra", "pon", "crea", "escribe", "añade", "borra", "mueve", "copia", "lee", "muestra", "dime", "sube", "baja",
        "öffne", "schließe", "suche", "finde", "erstelle", "schreibe", "spiele", "zeige",
    ]
    /// Words after these belong to what is being written, said or looked up.
    private static let dictation = #"\b(?:note|saying|says|that says|write|type|remind|reminder|message|email|mail|text|tweet|post|reply|send|tell (?!me)|draft|called|named|how to|écris|dis à|rappelle|escribe|recuérdame|schreibe)\b"#

    /// Words the user wants written or said as they are ("write to the bank that…"): they are thought of while they are spoken.
    static func isDictation(_ text: String) -> Bool { text.lowercased().range(of: #"\b(?:saying|says|that says|write|writes|type|remind me|reminder|tweet|draft|dictate|called|named|titled|tell (?!me)\w+|écris|dis à|rappelle|escribe|dile|recuérdame|schreib\w*|sag\b|erinner\w*)\b"#, options: .regularExpression) != nil }

    private static let question = #"(?:^|[.?!] ?)(?:(?:and|so|but|ok|okay|et|y|und) )*(?:which|who|who's|whose|where|when|qui|où|wer|wo|wann)\b|\b(?:what|what's|why|how|can you|could you|would you|will you|i want|i need|i'd like|i would like|let's|quel(?:le)?s?|quand|pourquoi|comment|combien|peux-tu|pouvez|est-ce|je veux|je voudrais|qué|cuál(?:es)?|quién|dónde|cuándo|cómo|cuánto|puedes|quiero|was|warum|wie|welche[rsn]?|kannst|ich möchte|ich will)\b|\?$"#

    /// The words ask for something somewhere: a verb of a request, or a question.
    static func holdsRequest(_ text: String) -> Bool {
        let t = text.lowercased().replacingOccurrences(of: "’", with: "'").trimmingCharacters(in: .whitespaces)
        return words(t).map(bare).contains(where: verbs.contains) || t.range(of: question, options: .regularExpression) != nil
    }

    /// `next` begins with a word that asks for something: a request of its own.
    static func isRequest(_ next: String) -> Bool { words(next).map(bare).drop { polite.contains($0) || joins.contains($0) }.first.map(verbs.contains) ?? false }

    static func words(_ text: String) -> [String] { text.split(whereSeparator: \.isWhitespace).map(String.init) }

    private static func bare(_ word: String) -> String {
        word.lowercased().replacingOccurrences(of: "’", with: "'").trimmingCharacters(in: CharacterSet(charactersIn: ",.;:!?…"))
    }

    /// The first whole request in `text`, once the next one has begun (its first word and one more are heard), or nil.
    static func cut(_ text: String) -> Cut? {
        let all = words(text), plain = all.map(bare)
        guard all.count >= 5 else { return nil }
        for i in 2 ..< all.count - 1 {
            let comma = all[i - 1].hasSuffix(",") || all[i - 1].hasSuffix(".")
            guard joins.contains(plain[i]) || comma else { continue }
            var n = i
            while n < plain.count, joins.contains(plain[n]) || (n > i && polite.contains(plain[n])) { n += 1 }
            guard n < plain.count - 1, verbs.contains(plain[n]), !joins.contains(plain[n + 1]) else { continue }
            let clause = all[..<i].joined(separator: " ").trimmingCharacters(in: CharacterSet(charactersIn: ",. "))
            // "Hey Jarvis, open…": the comma only follows the name.
            if plain[..<i].allSatisfy({ polite.contains($0) }) { continue }
            guard asks(clause) else { return nil }
            return Cut(clause: clause, words: n, next: plain[n])
        }
        return nil
    }

    /// A whole request of its own: it begins with a word that asks, names something, and holds no dictated words.
    private static func asks(_ clause: String) -> Bool {
        let w = words(clause).map(bare).drop { polite.contains($0) }
        guard let first = w.first, verbs.contains(first), w.count >= 2, let last = w.last, !VoicePause.isHanging(last) || ["on", "off", "up", "down"].contains(last) else { return false }
        return clause.lowercased().range(of: dictation, options: .regularExpression) == nil
    }

    /// What is left of `text` once `cut` was sent. A recognizer rewrites words it already showed, so the place is found by the word the
    /// next request began with, near where it was.
    static func rest(of text: String, after cut: Cut) -> String {
        let all = words(text)
        guard all.count > cut.words - 2 else { return "" }
        let near = [0, 1, -1, 2, -2, 3, -3].map { cut.words + $0 }.first { all.indices.contains($0) && bare(all[$0]) == cut.next }
        return all.dropFirst(near ?? cut.words).joined(separator: " ")
    }

    // MARK: Going on after a pause

    private static let onward = #"^(?:that|which|who|whose|where|when|for|with|without|in|on|at|from|to|of|about|by|under|between|because|so that|if|or|and|but|like|help|qui|que|pour|avec|sans|dans|où|para|con|sin|en|die|der|das|für|mit)\b"#

    /// `next` goes on with the sentence sent a moment ago ("search the best repos that can" … "edit videos").
    static func goesOn(_ next: String, after sent: String, seconds: TimeInterval) -> Bool {
        guard seconds < 7, !newAfterQuestion(next, after: sent), let last = words(sent).last.map(bare) else { return false }
        if VoicePause.isOpen(last) { return true }
        guard let first = words(next).first.map(bare), !verbs.contains(first) || first == "help" else { return false }
        return next.lowercased().range(of: onward, options: .regularExpression) != nil && cutless(next)
    }

    /// "What's the difference between a viaduct and an aqueduct?" … "And do the Brooklyn Bridge too": the question was whole, and is answered
    /// while the rest is done. Put together, its answer waited for the work (26 Dec 2026: 36 s).
    static func newAfterQuestion(_ next: String, after sent: String) -> Bool {
        guard sent.trimmingCharacters(in: .whitespaces).hasSuffix("?"), words(sent).count >= 4, let first = words(next).first.map(bare) else { return false }
        let n = words(next).count
        if n >= 4, next.trimmingCharacters(in: .whitespaces).hasSuffix("?") { return true } // another question
        return n >= 3 && (joins.contains(first) || next.lowercased().range(of: onward, options: .regularExpression) == nil)
    }

    /// "and turn it off" is a request of its own, not the end of the one before.
    private static func cutless(_ text: String) -> Bool {
        let w = words(text).map(bare)
        guard let first = w.first, joins.contains(first), w.count > 1 else { return true }
        return !verbs.contains(w[1])
    }
}
