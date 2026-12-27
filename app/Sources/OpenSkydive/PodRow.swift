// Where the four buttons lie in the pill under the orb, and which of them a point of the screen is on.
import CoreGraphics

enum PodRow {
    static let size: CGFloat = 30, gap: CGFloat = 4, between: CGFloat = 6, count = 4
    static let wide = CGFloat(count) * size + CGFloat(count - 1) * between + 2 * gap

    /// The button at `p`, counted from the left. `pill` as drawn on the screen (y upwards); the row is in its middle, at its top.
    static func button(at p: CGPoint, pill: CGRect, scale: CGFloat) -> Int? {
        guard pill.contains(p), scale > 0 else { return nil }
        let x = (p.x - (pill.midX - wide * scale / 2)) / scale - gap, y = (pill.maxY - p.y) / scale - gap
        let n = Int((x / (size + between)).rounded(.down))
        guard x >= 0, y >= 0, (0..<count).contains(n) else { return nil }
        let r = size / 2, dx = x - CGFloat(n) * (size + between) - r, dy = y - r
        return dx * dx + dy * dy <= r * r ? n : nil // round, as the light is
    }
}
