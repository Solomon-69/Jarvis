// The buttons under the orb stay as long as the pointer is anywhere round the orb and the bar. The orb and the bar are two windows that each
// report when the pointer comes and goes, and they overlap by a hair: on the way down the bar had already said "here" when the orb said "gone",
// and the bar went away under the pointer. So "gone" is only a question; the answer is where the pointer really is.
import CoreGraphics

enum HoverArea {
    /// Room round the orb and the bar in which the pointer still counts as there.
    static let room: CGFloat = 18

    /// One rectangle round both, up to the top edge of the screen. `bar` is empty while the bar is not out.
    static func rect(orb: CGRect, bar: CGRect, top: CGFloat, scale: CGFloat) -> CGRect {
        let both = bar.isEmpty ? orb : orb.union(bar), r = both.insetBy(dx: -room * scale, dy: -room * scale)
        return CGRect(x: r.minX, y: r.minY, width: r.width, height: max(r.height, top - r.minY + 1))
    }
}
