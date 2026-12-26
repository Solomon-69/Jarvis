import Foundation

/// The words of an utterance that come after those the app already acted on. The recognizer reads the whole utterance again each time, and
/// after a hang it says it all once more: without this everything was done a second time.
enum SpokenRest {
    static func after(_ given: String, in whole: String) -> String {
        guard !given.isEmpty else { return whole }
        let had = given.split(separator: " ").map(plain), now = whole.split(separator: " ")
        // The last words may be read a little differently the second time.
        let same = zip(had, now.map(plain)).filter { $0 == $1 }.count
        guard same * 10 >= min(had.count, now.count) * 7 else { return whole }
        return now.dropFirst(had.count).joined(separator: " ")
    }

    private static func plain(_ word: Substring) -> String { word.lowercased().filter { $0.isLetter || $0.isNumber } }
}
