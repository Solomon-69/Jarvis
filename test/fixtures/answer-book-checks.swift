import Foundation

/// A small tree that counts how often it is asked: the answers from the book are those of asking one by one.
@main struct Checks {
    static let names = ["role", "title", "parent"]
    static let tree: [String: [String: String]] = [
        "send": ["role": "AXButton", "title": "Send", "parent": "bar"], "bar": ["role": "AXToolbar", "parent": "window", "value": "x"],
        "window": ["role": "AXWindow", "title": "New Message"], "shy": ["role": "AXButton", "title": "Delete", "parent": "window"],
    ]
    static func main() {
        func say(_ ok: Bool, _ what: String) { print(ok ? "right" : "WRONG", what) }
        nonisolated(unsafe) var together = 0, single = 0
        func book() -> AnswerBook<String> {
            AnswerBook(together: names, all: { e, n in together += 1; return e == "shy" ? nil : n.map { tree[e]?[$0] as NSString? } },
                       one: { e, n in single += 1; return tree[e]?[n] as NSString? })
        }
        let b = book()
        var same = true
        for e in ["send", "bar", "window", "shy"] { for n in names + ["value"] { same = same && (b.get(e, n) as? String) == tree[e]?[n] } }
        say(same, "every answer is the one a single question gives")
        say(together == 4 && single == 7, "one question for three answers; one that does not answer together is asked one by one (\(together), \(single))")
        for e in ["send", "bar", "window"] { for n in names + ["value"] { _ = b.get(e, n) } }
        say(together == 4 && single == 7, "nothing is asked twice, also when the answer was: nothing")
        _ = book().get("send", "title")
        say(together == 5, "the next look asks afresh")
    }
}
