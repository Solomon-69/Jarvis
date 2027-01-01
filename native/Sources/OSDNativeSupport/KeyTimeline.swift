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
    /// The mouse in a game that has taken it over (a 3D view): a turn of the view, or a button that stays down. In the same timeline as the keys, so that
    /// running, turning and shooting go together (1 Jan 2027: in a practice shooter Jarvis walked for twelve minutes and never looked around).
    public struct Mouse: Equatable {
        public var at: Int, ms: Int, look: (dx: Int, dy: Int)?, button: String?
        public init(at: Int, ms: Int, look: (dx: Int, dy: Int)? = nil, button: String? = nil) { self.at = at; self.ms = ms; self.look = look; self.button = button }
        public static func == (a: Mouse, b: Mouse) -> Bool { a.at == b.at && a.ms == b.ms && a.look?.dx == b.look?.dx && a.look?.dy == b.look?.dy && a.button == b.button }
    }
    public enum MouseBeat: Equatable { case turn(at: Int, dx: Int, dy: Int), button(at: Int, name: String, down: Bool)
        public var at: Int { switch self { case .turn(let at, _, _), .button(let at, _, _): return at } }
    }
    /// A turn goes in small moves, one for each picture of the screen, which add up to exactly what was asked for.
    public static let moveEvery = 12
    public static func mouseBeats(_ list: [Mouse]) -> [MouseBeat] {
        list.flatMap { m -> [MouseBeat] in
            let from = max(0, min(m.at, longest)), ms = max(1, min(m.ms, longest - from))
            if let b = m.button { return [.button(at: from, name: b, down: true), .button(at: from + ms, name: b, down: false)] }
            guard let l = m.look else { return [] }
            let n = max(1, ms / moveEvery)
            return (1...n).map { i in .turn(at: from + ms * (i - 1) / n, dx: l.dx * i / n - l.dx * (i - 1) / n, dy: l.dy * i / n - l.dy * (i - 1) / n) }
        }.enumerated().sorted { ($0.element.at, $0.offset) < ($1.element.at, $1.offset) }.map(\.element)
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
