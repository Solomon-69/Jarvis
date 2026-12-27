import Foundation

/// What was asked of elements while one thing is looked at: each element is asked once for all of `together`, then answers from here. Each
/// question to an app is a round trip, and a busy page takes its time for every one. An element that does not answer them together is asked
/// one by one, as before: no answer is ever taken for "there is nothing". Kept for one look only.
public final class AnswerBook<Element: Hashable> {
    private let together: [String], all: (Element, [String]) -> [AnyObject?]?, one: (Element, String) -> AnyObject?
    private var known: [Element: [String: AnyObject?]] = [:]

    /// `all` answers every name in the same order (nil: the element does not answer that way), `one` a single name.
    public init(together: [String], all: @escaping (Element, [String]) -> [AnyObject?]?, one: @escaping (Element, String) -> AnyObject?) {
        self.together = together; self.all = all; self.one = one
    }

    public func get(_ element: Element, _ name: String) -> AnyObject? {
        if let kept = known[element]?[name] { return kept }
        if together.contains(name), known[element]?[together[0]] == nil, let answers = all(element, together), answers.count == together.count {
            var row = known[element] ?? [:]
            for (n, a) in zip(together, answers) { row.updateValue(a, forKey: n) }
            known[element] = row
            return row[name] ?? nil
        }
        let answer = one(element, name)
        known[element, default: [:]].updateValue(answer, forKey: name)
        return answer
    }
}
