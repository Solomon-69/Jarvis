// How the pointer looks between two places, after Skydive's (Solomon's recording of 29 December 2026, 30 pictures a second): it leaves as a long thin
// drop, thick in front and pointed behind, on a slight curve; arrives as a small dot; and the arrow grows out of the dot. Only numbers and one
// outline; SecondPointer draws them. The way takes as long as before, and no click waits for it.
import Foundation
import CoreGraphics

struct PointerDrop {
    private var path = PointerPath(from: .zero, to: .zero), bend: CGFloat = 0, far = false
    /// The tail is where the head was this long ago, the dot stands this long after the arrival, and the arrow takes this long to grow.
    static let lag: TimeInterval = 0.045, dot: TimeInterval = 0.09, grow: TimeInterval = 0.13, ring: TimeInterval = 0.3
    static let radius: CGFloat = 5.5, longest: CGFloat = 130, near: CGFloat = 60

    /// Points with y downwards, as on the screen. A short way keeps the arrow.
    mutating func begin(_ path: PointerPath) {
        self.path = path
        let d = hypot(path.to.x - path.from.x, path.to.y - path.from.y)
        far = d >= Self.near
        bend = far ? min(36, d * 0.06) : 0
    }

    /// The place after `gone` seconds, beside the straight line by a slight curve.
    func head(_ gone: TimeInterval) -> CGPoint {
        let p = path.point(after: gone), dx = path.to.x - path.from.x, dy = path.to.y - path.from.y, d = max(1, hypot(dx, dy))
        let e = max(0, min(1, hypot(p.x - path.from.x, p.y - path.from.y) / d)), off = bend * sin(.pi * e)
        return CGPoint(x: p.x + dy / d * off, y: p.y - dx / d * off)
    }

    /// How large the arrow is: its own size at rest, gone on the way, growing after the dot, a little over its size once.
    func arrow(_ gone: TimeInterval) -> CGFloat {
        guard far else { return 1 }
        let t = (gone - path.length - Self.dot) / Self.grow
        if t <= 0 { return 0 }
        if t >= 1 { return 1 }
        let u = t - 1
        return CGFloat(1 + 2.2 * u * u * u + 1.2 * u * u)
    }

    /// The outline of the drop, or of the dot: a round head and a tail that ends in a point. Nil when only the arrow is to be seen.
    func outline(_ gone: TimeInterval) -> (head: CGPoint, tail: CGPoint)? {
        guard far, arrow(gone) < 0.5 else { return nil }
        let h = head(gone); var t = head(max(0, gone - Self.lag))
        let l = hypot(h.x - t.x, h.y - t.y)
        if l > Self.longest { t = CGPoint(x: h.x + (t.x - h.x) * Self.longest / l, y: h.y + (t.y - h.y) * Self.longest / l) }
        return (h, t)
    }

    /// `y` counted upwards here, as layers do: the caller has turned the points round already.
    static func shape(head: CGPoint, tail: CGPoint) -> CGPath {
        let p = CGMutablePath(), dx = head.x - tail.x, dy = head.y - tail.y, l = hypot(dx, dy)
        guard l > radius else { p.addEllipse(in: CGRect(x: head.x - radius, y: head.y - radius, width: 2 * radius, height: 2 * radius)); return p }
        let a = atan2(dy, dx), r = max(3.2, radius - l * 0.014) // the longer, the thinner
        p.addArc(center: head, radius: r, startAngle: a - .pi / 2, endAngle: a + .pi / 2, clockwise: false)
        p.addLine(to: tail)
        p.closeSubpath()
        return p
    }

    /// The ring that opens where it arrived: how wide and how strong; nil when it is over.
    func ring(_ gone: TimeInterval) -> (radius: CGFloat, strength: CGFloat)? {
        let t = (gone - path.length) / Self.ring
        guard t >= 0, t < 1 else { return nil }
        return (6 + 20 * CGFloat(1 - (1 - t) * (1 - t)), CGFloat(1 - t))
    }

    func isStill(_ gone: TimeInterval) -> Bool { gone > path.length + max(Self.ring, far ? Self.dot + Self.grow : 0) }
}
