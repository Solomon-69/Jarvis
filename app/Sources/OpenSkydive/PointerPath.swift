// Where the pointer goes and how: straight from where it is to the next thing the agent acts on, and there it stays until the one after.
// A step that names no place (typing, a key) moves nothing: the pointer has no resting place to go back to.
import Foundation
import CoreGraphics

struct PointerPath {
    let from: CGPoint, to: CGPoint
    let length: TimeInterval

    /// `speed`: the Mouse speed setting; it only ever makes the way shorter, since the next step may come at once.
    init(from: CGPoint, to: CGPoint, speed: Double = 1) {
        self.from = from
        self.to = to
        length = Self.travel(hypot(to.x - from.x, to.y - from.y)) / max(1, speed)
    }

    /// How long the pointer takes over `d` points: seen by the eye, over before the next step.
    static func travel(_ d: CGFloat) -> TimeInterval { 0.04 + min(0.06, Double(d) * 0.00008) }

    /// The place on the straight line after `elapsed` seconds, with a hand's speed: leaves gently, arrives softly.
    func point(after elapsed: TimeInterval) -> CGPoint {
        let t = max(0, min(1, elapsed / length)), u = pow(t, 0.8), e = u * u * u * (10 + u * (6 * u - 15))
        return CGPoint(x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e)
    }

    /// The place a step of the service names, in top-left global screen points; nil when it names none.
    static func target(of step: [String: Any]) -> CGPoint? {
        if let p = step["point"] as? [Double], p.count == 2 { return CGPoint(x: p[0], y: p[1]) }
        if let x = step["x"] as? Double, let y = step["y"] as? Double { return CGPoint(x: x, y: y) }
        return (step["target"] as? [String: Any]).flatMap(target)
    }
}
