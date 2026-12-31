import Foundation

/// Which place of a long page is about some words.
public enum PartPick {
    /// A paragraph or two. A whole screen took the line of links over a section for the text about the thing.
    static let near = 260.0

    /// Do the words stand in the text as whole words? "Mars" is not in "Marshall".
    public static func says(_ text: String, _ words: String) -> Bool {
        let word = NSRegularExpression.escapedPattern(for: words.trimmingCharacters(in: .whitespaces))
        return !word.isEmpty && text.range(of: "(?<![\\p{L}\\p{N}])\(word)(?:s|'s|’s)?(?![\\p{L}\\p{N}])", options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// The first of the places after which the most others follow within a paragraph or two.
    public static func densest(_ tops: [Double]) -> Int? {
        let near = tops.map { y in tops.filter { $0 >= y && $0 < y + Self.near }.count }
        return near.max().flatMap { near.firstIndex(of: $0) }
    }
}
