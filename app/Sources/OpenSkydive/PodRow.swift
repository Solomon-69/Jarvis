// Where the buttons lie in the pill under the orb, and which of them a point of the screen is on.
import CoreGraphics

enum PodRow {
    static let size: CGFloat = 30, gap: CGFloat = 4, between: CGFloat = 6
    /// At rest: talk, type, voice, Settings, Quit. While Jarvis works: the first three.
    static let atRest = 5, atWork = 3
    static let tall = size + 2 * gap
    static func wide(_ count: Int) -> CGFloat { CGFloat(count) * size + CGFloat(count - 1) * between + 2 * gap }

    /// The button at `p`, counted from the left. `pill` as drawn on the screen (y upwards); the row is in its middle, at its top.
    static func button(at p: CGPoint, pill: CGRect, count: Int, scale: CGFloat) -> Int? {
        guard pill.contains(p), scale > 0 else { return nil }
        let x = (p.x - (pill.midX - wide(count) * scale / 2)) / scale - gap, y = (pill.maxY - p.y) / scale - gap
        let n = Int((x / (size + between)).rounded(.down))
        guard x >= 0, y >= 0, (0..<count).contains(n) else { return nil }
        let r = size / 2, dx = x - CGFloat(n) * (size + between) - r, dy = y - r
        return dx * dx + dy * dy <= r * r ? n : nil // round, as the light is
    }
}
