// The name the user gave it, beside "Jarvis", which always works too. The app keeps its own name. Kept with it: how the two recognizers of this Mac
// spell that name when many voices say it (NameTraining), because a name a recognizer does not know comes out as other words.
import Foundation

struct OwnName: Codable, Equatable {
    var name: String
    /// Spellings that are no word of their own: heard anywhere the name may stand.
    var alike: [String] = []
    /// Everyday words the name is heard as ("Macs" for Max): they count only after "hey".
    var greeted: [String] = []

    private static let key = "ownName", longest = 24, mostWords = 2
    private static let lock = NSLock()
    nonisolated(unsafe) private static var cache: OwnName?? = .none

    static var current: OwnName? {
        get { lock.withLock {
            if let cache { return cache }
            let kept = UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(OwnName.self, from: $0) }
            cache = .some(kept)
            return kept
        } }
        set {
            lock.withLock { cache = .some(newValue) }
            if let newValue, let data = try? JSONEncoder().encode(newValue) { UserDefaults.standard.set(data, forKey: key) } else { UserDefaults.standard.removeObject(forKey: key) }
            WakePhrase.namesChanged()
        }
    }

    /// What was typed as a name that can be called, or nil: letters only, one or two words.
    static func clean(_ typed: String) -> String? {
        let words = typed.split(whereSeparator: \.isWhitespace).map(String.init), name = words.joined(separator: " ")
        guard (1...mostWords).contains(words.count), (2...longest).contains(name.count),
              name.unicodeScalars.allSatisfy({ CharacterSet.letters.contains($0) || " '’-.".unicodeScalars.contains($0) }), name.contains(where: \.isLetter) else { return nil }
        return name
    }

    /// Something heard, as a piece of a pattern: the spaces and marks between its words do not matter.
    static func pattern(_ heard: [String]) -> String {
        heard.map { $0.components(separatedBy: CharacterSet.alphanumerics.inverted).filter { !$0.isEmpty }.map(NSRegularExpression.escapedPattern(for:)).joined(separator: "\\W*") }
            .filter { !$0.isEmpty }.sorted { $0.count > $1.count }.joined(separator: "|")
    }
}
