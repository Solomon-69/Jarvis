import Foundation

/// Which heard words are Jarvis's own voice out of the loudspeaker. The recognizer mishears it a little ("Maps shows a 16-minute walk" came back as
/// "Map shows a six"), and Jarvis stopped in the middle of its own answer (28 Dec 2026).
enum OwnVoice {
    private static let numbers: Set<String> = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen",
        "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety", "hundred"]

    /// The person talks: at least two words that were not said, and they are half of what was heard or more.
    static func somebodyElse(heard: [String], said: Set<String>, nods: Set<String>) -> Bool {
        let own = heard.filter { !nods.contains($0) && !isEcho($0, of: said) }
        // Heard from a word Jarvis is just saying ("Maps should be a very", for "Maps shows a public …"): only more words of their own are a person.
        let begins = heard.first.map { $0.count >= 3 && isEcho($0, of: said) } ?? false
        return own.count >= (begins ? 4 : 2) && own.count * 2 >= heard.count
    }

    static func isEcho(_ word: String, of said: Set<String>) -> Bool {
        if said.contains(word) { return true }
        if numbers.contains(word) || word.allSatisfy(\.isNumber) { return said.contains { numbers.contains($0) || $0.contains(where: \.isNumber) } }
        return word.count >= 3 && said.contains { $0.count >= 3 && oneApart(word, $0) }
    }

    /// One letter more, less or another.
    static func oneApart(_ a: String, _ b: String) -> Bool {
        let x = Array(a), y = Array(b)
        guard abs(x.count - y.count) <= 1 else { return false }
        var start = 0
        while start < min(x.count, y.count), x[start] == y[start] { start += 1 }
        var end = 0
        while end < min(x.count, y.count) - start, x[x.count - 1 - end] == y[y.count - 1 - end] { end += 1 }
        return max(x.count, y.count) - start - end <= 1
    }
}
