// Whether the reply to a spoken task is worth a card on the screen. What was said to the corner stays in the corner: a task that is
// simply done ends with the voice and the mark coming to rest. A card comes up only for something to read: the answer to a question,
// a result that was asked for, or a failure.
import Foundation

enum SpokenReply {
    /// A reply of several lines and more than this is a text to read, not a "done".
    static let brief = 200

    static func isWorthReading(asked: String, reply: String) -> Bool {
        asksForWords(asked) || (reply.count > brief && reply.contains("\n"))
    }

    /// A question, or a task whose result is something to know (English, French, Spanish, German, Chinese).
    static func asksForWords(_ said: String) -> Bool {
        let s = said.lowercased().folding(options: .diacriticInsensitive, locale: nil).trimmingCharacters(in: .whitespacesAndNewlines)
        return s.contains("?") || s.contains("？") || patterns.contains { s.range(of: $0, options: .regularExpression) != nil }
    }

    private static let patterns = [
        // Opens with a question word, after "hey", "so", "and", "okay"…
        #"^(?:(?:hey|hi|ok|okay|so|and|um|uh|well|right|please|jarvis|alors|et|oye|y)[ ,]+)*(?:what|who|whose|whom|when|where|why|how|which|is|are|was|were|does|do i|do we|did|has|have i|am i|qui|que|quoi|quand|ou est|ou sont|pourquoi|comment|combien|quel|quelle|quels|quelles|est-ce|qu'|quien|quienes|cuando|donde|por que|como|cuanto|cuanta|cuantos|cuantas|cual|cuales|wer|was|wann|wo|warum|wie|welche[rs]?)\b"#,
        #"\b(?:tell me|let me know|explain|describe|summari[sz]e|sum up|add up|work out|calculate|compare|count|translate|find out|look up|research|recommend|suggest|check (?:if|whether|what|how)|read (?:me|out|it)|what's|how (?:many|much)|remind me what|give me (?:the|a) (?:list|answer|number|summary))\b"#,
        #"\b(?:dis-moi|dites-moi|explique|resume|calcule|compte|compare|traduis|combien|lis-moi)\b"#,
        #"\b(?:dime|explica|explicame|resume|calcula|cuenta|compara|traduce|cuanto|leeme)\b"#,
        #"\b(?:sag mir|erklare|zusammenfass|berechne|zahle|vergleiche|ubersetze|wie viele?)\b"#,
        #"告诉我|告訴我|什么|什麼|多少|几个|幾個|为什么|為什麼|怎么|怎麼|哪|谁|誰|解释|解釋|总结|總結|翻译|翻譯|吗|嗎"#,
    ]
}
