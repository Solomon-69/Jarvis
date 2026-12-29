// Which of the things a recognizer wrote are the name. No screen, no sound.
import Foundation

enum NameSpellings {
    private static let greeting = "^\\W*(?:(?:hey|hay|hi|hello|ok|okay|ey|ay|eh|a|et|he|hé|they)\\b\\W*)?"

    /// Other assistants: somebody who calls one of them does not mean this one.
    private static let others: Set = ["siri", "alexa", "google", "cortana", "bixby"]

    static func plain(_ s: String) -> String { s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).components(separatedBy: CharacterSet.alphanumerics.inverted).filter { !$0.isEmpty }.joined(separator: " ") }

    /// "Hey Zephyr, open Safari." before "open" -> "Zephyr". Nil when the words after the name were not understood: then nobody knows where it ends.
    static func name(in line: String, before end: String) -> String? {
        guard let stop = line.range(of: "\\b\(end)", options: [.regularExpression, .caseInsensitive]) else { return nil }
        let head = line[..<stop.lowerBound].replacingOccurrences(of: greeting, with: "", options: [.regularExpression, .caseInsensitive])
        let p = plain(head)
        return p.isEmpty || p.split(separator: " ").count > 4 ? nil : p
    }

    /// Sorts what was heard. `isWord`: whether something is an everyday word. A spelling counts when it was heard twice, or once and is near the name; an
    /// everyday word only after "hey"; the name of another assistant never; one of three letters or less never, unless it is the name itself.
    static func sort(_ heard: [String], name: String, isWord: (String) -> Bool) -> OwnName {
        let own = plain(name), counts = Dictionary(heard.map { (plain($0), 1) }, uniquingKeysWith: +)
        var out = OwnName(name: name)
        for (s, n) in counts.sorted(by: { ($0.value, $1.key) > ($1.value, $0.key) }) where s != own && s.count > 3 && !others.contains(s) {
            let near = Double(distance(sound(s), sound(own))) / Double(max(sound(s).count, sound(own).count, 1))
            guard near <= 0.34 || (n >= 3 && near <= 0.5) else { continue }
            if s.split(separator: " ").allSatisfy({ isWord(String($0)) }) { out.greeted.append(s) } else { out.alike.append(s) }
        }
        return out
    }

    /// Letters that sound alike become one, double ones too.
    static func sound(_ s: String) -> String {
        var t = s.replacingOccurrences(of: " ", with: "")
        for (a, b) in [("ph", "f"), ("ck", "k"), ("sch", "sh"), ("qu", "kw"), ("x", "ks"), ("c", "k"), ("z", "s"), ("y", "i"), ("w", "v"), ("gh", "g"), ("h", ""), ("e", "a"), ("o", "a"), ("u", "a"), ("i", "a")] { t = t.replacingOccurrences(of: a, with: b) }
        return t.reduce(into: "") { if $0.last != $1 { $0.append($1) } }
    }

    static func distance(_ a: String, _ b: String) -> Int {
        let a = Array(a), b = Array(b)
        var row = Array(0...b.count)
        for i in a.indices {
            var last = row[0]
            row[0] = i + 1
            for j in b.indices { let up = row[j + 1]; row[j + 1] = min(up + 1, row[j] + 1, last + (a[i] == b[j] ? 0 : 1)); last = up }
        }
        return row[b.count]
    }
}
