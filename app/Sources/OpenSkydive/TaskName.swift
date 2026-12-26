// The name of a task as it stands under the orb while Jarvis works: a few words of what was asked ("Can you organize my desktop files for
// me, please?" is "Organize my desktop files"). It is set once and stays for the whole task: single actions change too fast to be read.
import Foundation

enum TaskName {
    static let longest = 34, mostWords = 6
    private static let polite = try! NSRegularExpression(
        pattern: "^(?:(?:hey|ok|okay|hi|jarvis|please|now|so|and|then|just|also|can you|could you|would you|will you|can we|i want you to|i'd like you to|i need you to|i want to|let's|go ahead and)[\\s,]+)+",
        options: .caseInsensitive)
    /// Words a name does not end with.
    private static let loose: Set<String> = ["a", "an", "the", "my", "your", "and", "or", "of", "to", "in", "on", "for", "from", "with", "at", "by", "me", "it", "is", "are", "that", "this", "please", "then", "about", "into"]

    static func of(_ said: String) -> String {
        let flat = said.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let bare = polite.stringByReplacingMatches(in: flat, range: NSRange(flat.startIndex..., in: flat), withTemplate: "")
        // The first thing asked for; a comma inside a name of a few words is not its end.
        let first = bare.components(separatedBy: CharacterSet(charactersIn: ".?!;:\n")).first { !$0.trimmingCharacters(in: .whitespaces).isEmpty } ?? ""
        let clause = first.components(separatedBy: ", ").first { $0.split(separator: " ").count > 1 } ?? first
        var words: [Substring] = []
        for w in clause.split(separator: " ") {
            guard words.count < mostWords, (words + [w]).joined(separator: " ").count <= longest else { break }
            words.append(w)
        }
        while let last = words.last, words.count > 1, loose.contains(last.lowercased()) { words.removeLast() }
        let name = words.joined(separator: " ").trimmingCharacters(in: CharacterSet(charactersIn: ", "))
        return name.count < 3 ? "" : name.prefix(1).uppercased() + name.dropFirst()
    }
}
