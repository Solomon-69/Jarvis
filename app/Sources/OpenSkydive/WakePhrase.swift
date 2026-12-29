// How the app is called: "Jarvis" or "Hey Jarvis", and the words that end a conversation or stop a task.
import Foundation

/// The wake phrase in a line of recognized speech.
enum WakePhrase {
    static let name = "Jarvis"
    private static let builtIn = "jarvis|jervis|jarvi|jarves|jarvus|javis|jarviss|jarvys|garvis|charvis"
    /// What a greeting is heard as when the name follows: with an accent "hey" becomes "a", "et" or "play".
    private static let calls = "hey|hay|hi|hello|ok|okay|yo|ey|ay|eh|hé|et|oye|salut|dis|a|play|nee|nay"
    private static let um = "(?:(?:um|uh|euh)\\W+)?"
    /// The two patterns, made again when the user gives it another name (OwnName).
    private struct Patterns {
        /// The name, greeted or alone, opens the line.
        let opening: NSRegularExpression
        /// The same further on: after the end of a sentence, or with a clear greeting. In a room that is never quiet a line does not start with the call.
        let later: NSRegularExpression

        init(_ own: OwnName?) {
            let mine = own.map { OwnName.pattern([$0.name] + $0.alike) } ?? "", names = mine.isEmpty ? builtIn : "\(builtIn)|\(mine)"
            let words = own.map { OwnName.pattern($0.greeted) } ?? "", hey = "hey|hay|hi|hello|ok|okay|hé|salut"
            let greeted = words.isEmpty ? "" : "|(?:\(hey))\\W+(?:\(words))"
            opening = regex("^\\W*\(um)(?:(?:(?:\(calls))\\W+){0,2}(?:\(names))\(greeted))\\b\\W*")
            later = regex("(?:(?:[.!?…]\\s+\(um)(?:(?:\(calls))\\W+){0,2}|\\b(?:hey|hi|hello|ok|okay|hé|salut)\\W+)(?:\(names))\(words.isEmpty ? "" : "|\\b(?:\(hey))\\W+(?:\(words))"))\\b\\W*")
        }
    }
    private static let lock = NSLock()
    nonisolated(unsafe) private static var made: Patterns?
    private static var patterns: Patterns {
        let (have, from) = lock.withLock { (made, turn) }
        if let have { return have }
        let new = Patterns(OwnName.current)
        lock.withLock { if turn == from { made = new } } // the name may have changed meanwhile
        return new
    }
    nonisolated(unsafe) private static var turn = 0
    static func namesChanged() { lock.withLock { made = nil; turn += 1 } }
    /// What the recognizers are told to expect.
    static var vocabulary: [String] { ([name] + (OwnName.current.map { [$0.name] } ?? [])).flatMap { ["Hey \($0)", $0] } }

    private static func regex(_ p: String) -> NSRegularExpression { try! NSRegularExpression(pattern: p, options: .caseInsensitive) }
    private static func end(of re: NSRegularExpression, in text: String) -> String.Index? {
        re.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)).flatMap { Range($0.range, in: text) }?.upperBound
    }

    /// How the voice models that write whole sentences spell the name at the start of one ("Java's open Safari", heard on 26 Dec 2026).
    private static let misspelt = regex("^\\W*\(um)(?:(?:\(calls))\\W+){0,2}(?:java.?s|jarvas|jarvi.?s|java is)\\b")

    /// The line with the name in its own spelling, for what a voice take heard. The ear that waits for the name does not use this: it would wake too easily.
    static func spelled(_ text: String) -> String { (end(of: misspelt, in: text) ?? end(of: alike, in: text)).map { name + text[$0...] } ?? text }
    /// After a clear greeting a word that begins and goes on like the name is the name ("Hey Jivus, my daughter has a school project"), and so is the name without its first
    /// sound after whatever "hey" was heard as ("Page Arvis, load this page again"): both heard aloud on 27 Dec 2026. "He carves wood" and "ask Harvey" are neither.
    private static let alike = regex("^\\W*\(um)(?:(?:hey|hi|hello|ok|okay)\\W+(?!jeeves|jives)(?:(?:dj|j)[aeiouy]{1,2}r?[aeiouy]?v[aeiouy]{0,2}(?:s|z|ss|ce|x)|j[aeiou]r?[gbfw][aeiou]s)|(?:hey|hay|hi|page|paige|pay|pays|hate|they|day|ate|eight|ok|okay)\\W+(?:h?ar[vb][iu]ss?|jarv[iu]ss?))\\b")

    /// Somebody calls the app.
    /// How often the name is called in a line.
    static func callCount(in text: String) -> Int {
        let all = NSRange(text.startIndex..., in: text)
        return Set([patterns.opening, patterns.later].flatMap { $0.matches(in: text, range: all).map { NSMaxRange($0.range) } }).count
    }
    static func calls(in text: String) -> Bool { end(of: patterns.opening, in: text) != nil || end(of: patterns.later, in: text) != nil }

    /// The line without the call in front of it. `first`: the line that opened the conversation, whose words before the call were for somebody else.
    static func strip(_ text: String, first: Bool = false) -> String {
        guard let from = end(of: patterns.opening, in: text) ?? (first ? end(of: patterns.later, in: text) : nil) else { return text }
        return String(text[from...])
    }

    /// Its names as `plain` writes them, for "stop, Jarvis".
    private static var called: String {
        let own = OwnName.current.map { [$0.name] + $0.alike } ?? []
        return ([name] + own).map { NSRegularExpression.escapedPattern(for: bare($0)) }.filter { !$0.isEmpty }.joined(separator: "|")
    }

    /// What ends a conversation: "thanks", "that's all", "never mind".
    static func endsConversation(_ text: String) -> Bool {
        let ends = "thanks(?: that| that's| it's| at| as| let's) all|thanks|thank you|thanks a lot|thank you very much|that's all|that's it|that is all|that will be all|never mind|nevermind|forget it|(?:you can |please )?(?:stop|quit) listening(?: to me| now| please)?|go away|goodbye|bye|merci|merci beaucoup|c'est tout|c'est bon|laisse tomber|au revoir|gracias|muchas gracias|eso es todo|nada mas|adios"
        let around = "ok|okay|great|perfect|cool|no|super|for now|\(called)"
        return plain(text).range(of: "^(?:(?:\(around)) )*(?:\(ends))(?: (?:\(ends)|\(around)))*$", options: .regularExpression) != nil
    }

    /// "Stop listening": the tasks end as well, unless one is saving, sending or fetching something (the service decides, wind-down.js).
    static func stopsListening(_ text: String) -> Bool {
        plain(text).range(of: "\\b(?:stop|quit) listening\\b|\\b(?:arrete d ecouter|deja de escuchar)\\b", options: .regularExpression) != nil
    }

    /// What stops the task in progress: "stop", "cancel that".
    static func stops(_ text: String) -> Bool {
        plain(text).range(of: "^(?:(?:ok|okay|no|wait|please) )?(?:stop|stop it|stop that|stop now|cancel|cancel it|cancel that|abort|arrete|arrete toi|annule|para|detente|cancela)(?: please| (?:\(called)))?$", options: .regularExpression) != nil
    }

    /// While a task runs, every way of saying "stop" and nothing else: "wait", "pause", "hold on", "leave GeoGuessr". The service has the same words
    /// (src/agent/halt.js; test/halt.test.js holds the two together): here they need no way to it and back.
    static let halting = #"^(?:(?:ok|okay|no|hey|oh|please|now|right now|jarvis) )*(?:(?:stop|pause|freeze|halt|cancel|abort)(?: (?:it|that|this|everything|there|right there|the game|the task))?|(?:stop|quit) (?:playing|working|doing that|what you're doing)|(?:wait|hold on|hang on|hold up|hold it|one moment|just a moment)(?: (?:for )?(?:a|one|just a) (?:second|sec|moment|minute|bit))?|(?:that's |ok )?enough|leave (?:the game|geo ?guess+e?r)|arrete(?: toi| tout| ca)?|attends|annule|para|espera|detente|cancela|warte|halt an)(?: (?:(?:stop|pause|freeze|halt|cancel|abort)(?: (?:it|that|this|everything|there|right there|the game|the task))?|(?:stop|quit) (?:playing|working|doing that|what you're doing)|(?:wait|hold on|hang on|hold up|hold it|one moment|just a moment)(?: (?:for )?(?:a|one|just a) (?:second|sec|moment|minute|bit))?|(?:that's |ok )?enough|leave (?:the game|geo ?guess+e?r)|arrete(?: toi| tout| ca)?|attends|annule|para|espera|detente|cancela|warte|halt an|ok|okay|no|hey|oh|please|now|right now|jarvis))*$"#
    static func halts(_ text: String) -> Bool { plain(text).range(of: halting, options: .regularExpression) != nil }

    private static func plain(_ text: String) -> String { bare(strip(text)) }
    private static func bare(_ text: String) -> String {
        text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).replacingOccurrences(of: "’", with: "'")
            .components(separatedBy: CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "'")).inverted).filter { !$0.isEmpty }.joined(separator: " ")
    }
}
