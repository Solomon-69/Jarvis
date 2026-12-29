import Foundation

/// Which keys go down and up, and when: "W for two seconds, and A with it from the first to the second half". Pure, so it is tested without a keyboard.
public struct KeyTimeline {
    public struct Press: Equatable {
        public var key: String, at: Int, ms: Int
        public init(key: String, at: Int, ms: Int) { self.key = key; self.at = at; self.ms = ms }
    }
    public struct Beat: Equatable {
        public var at: Int, key: String, down: Bool
        public init(at: Int, key: String, down: Bool) { self.at = at; self.key = key; self.down = down }
    }
    /// Ten minutes in one request. A key that is to stay down longer is pressed with "keydown" and let go with "keyup".
    public static let longest = 600_000

    /// In the order they happen; at the same moment a key is let go before another goes down, so a key can follow itself.
    public static func beats(_ presses: [Press]) -> [Beat] {
        let all = presses.flatMap { p -> [Beat] in
            let from = max(0, min(p.at, longest)), to = min(longest, from + max(1, p.ms))
            return [Beat(at: from, key: p.key, down: true), Beat(at: to, key: p.key, down: false)]
        }
        return all.enumerated().sorted { a, b in
            (a.element.at, a.element.down ? 1 : 0, a.offset) < (b.element.at, b.element.down ? 1 : 0, b.offset)
        }.map(\.element)
    }

    /// "w+a" is both keys; "+" alone is the key "+".
    public static func split(_ spec: String) -> [String] {
        let t = spec.trimmingCharacters(in: .whitespaces)
        if t == "+" { return ["+"] }
        return t.split(separator: "+").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }
}
