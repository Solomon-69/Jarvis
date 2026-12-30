// How a pointer on its way is pulled long and thin, and settles where it arrives. Only numbers; SecondPointer draws them.
import Foundation
import CoreGraphics

struct PointerStretch {
    /// Along the way: 0 is its own shape, 1 twice as long; below 0 it is squashed.
    var amount: CGFloat = 0
    private var angle: CGFloat = 0, most: CGFloat = 0, length: TimeInterval = 0.1
    /// How the squash after the arrival swings out: its size against the stretch, swings a second, and how fast it fades.
    private static let squash: CGFloat = 0.32, swing = 5.5, fade = 13.0, longest: CGFloat = 0.95, still = 0.32

    /// Points with y downwards, as on the screen.
    mutating func begin(from: CGPoint, to: CGPoint, length: TimeInterval) {
        let d = hypot(to.x - from.x, to.y - from.y)
        angle = -atan2(to.y - from.y, to.x - from.x) // layers count y upwards
        most = Self.longest * min(1, d / 420)
        self.length = max(0.01, length)
    }

    /// `gone`: seconds since it left.
    mutating func move(_ gone: TimeInterval) {
        if gone <= length { amount = most * CGFloat(sin(.pi * pow(max(0, gone) / length, 0.85))); return }
        let t = gone - length
        amount = -most * Self.squash * CGFloat(sin(2 * .pi * Self.swing * t) * exp(-Self.fade * t))
    }

    /// For a pointer that never rests, only follows (the drawing board): pulled along the way it goes now, as long as it is fast.
    /// `speed` in points a second, y downwards; it is already smoothed, so that a zigzag doesn't make it flutter.
    mutating func flow(_ speed: CGVector) {
        let v = hypot(speed.dx, speed.dy)
        if v > 20 { angle = -atan2(speed.dy, speed.dx) }
        amount = Self.longest * min(1, v / 2200)
    }

    func isStill(_ gone: TimeInterval) -> Bool { gone > length + Self.still }

    /// As much longer as thinner, so its area stays the same.
    var transform: CGAffineTransform {
        let k = max(0.6, 1 + amount)
        return CGAffineTransform(rotationAngle: angle).scaledBy(x: k, y: 1 / k).rotated(by: -angle)
    }
}
