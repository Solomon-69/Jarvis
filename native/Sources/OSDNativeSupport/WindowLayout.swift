import CoreGraphics

/// Where the windows of a task stand: one large one, or two that work together beside each other, with the same narrow gap all round. Three
/// columns only on a wide screen, and never quarters (council of 26 Dec 2026, evening). The place under the pill of the orb stays free the
/// whole time, so that no window has to jump when it comes. Counted from the top, as windows are.
public enum WindowLayout {
    /// A screen this wide has room for more air; from `three` on for three windows.
    static let wide: CGFloat = 1900, three: CGFloat = 2400, most: CGFloat = 1600, pair: CGFloat = 2016
    /// Narrower than this no app is easy to use beside another one.
    static let useful: CGFloat = 480

    public static func gap(_ area: CGRect) -> CGFloat { area.width >= wide ? 16 : 8 }
    /// How many windows a screen shows side by side at most.
    public static func room(_ area: CGRect) -> Int { area.width >= three ? 3 : 2 }

    /// The part of `area` (what the menu bar and the Dock leave free) that windows may take. `under`: how far down the pill reaches.
    public static func frame(_ area: CGRect, under: CGFloat?, count: Int) -> CGRect {
        let g = gap(area), top = max(area.minY + g, (under ?? area.minY) + g)
        var f = CGRect(x: area.minX + g, y: top, width: area.width - 2 * g, height: area.maxY - g - top)
        let limit = area.width < wide ? f.width : count == 1 ? most : count == 2 ? pair : f.width
        if f.width > limit { f.origin.x = (area.midX - limit / 2).rounded(); f.size.width = limit }
        return f
    }

    /// Do windows that need at least these widths fit beside each other?
    public static func fits(_ least: [CGFloat], in area: CGRect) -> Bool {
        guard least.count > 1 else { return true }
        guard least.count <= room(area) else { return false }
        return least.map { max($0, useful) }.reduce(gap(area) * CGFloat(least.count - 1), +) <= frame(area, under: nil, count: least.count).width
    }

    /// The columns for `count` windows, the main one first. `least`: how wide each has to be; the ones beside it give way.
    public static func places(_ count: Int, in area: CGRect, under: CGFloat?, least: [CGFloat] = []) -> [CGRect] {
        guard count > 0 else { return [] }
        let g = gap(area), f = frame(area, under: under, count: count), all = f.width - g * CGFloat(count - 1), even = (all / CGFloat(count)).rounded(.down)
        var widths = (0..<count).map { max(even, $0 < least.count ? least[$0].rounded(.up) : 0) }
        // What the wide ones take more comes from those that have room to give.
        var over = widths.reduce(0, +) - all
        for i in widths.indices.reversed() where over != 0 {
            let floor = max(useful, i < least.count ? least[i].rounded(.up) : 0), give = over > 0 ? min(over, max(0, widths[i] - floor)) : over
            widths[i] -= give
            over -= give
        }
        var x = f.minX
        return widths.map { w in defer { x += w + g }; return CGRect(x: max(f.minX, min(x, f.maxX - w)), y: f.minY, width: w, height: f.height) }
    }

    /// Two beside each other, one of them of a size that cannot change (Calculator): it keeps its size at the outer edge, the other gets the rest.
    public static func beside(fixed: [CGSize?], _ places: [CGRect]) -> [CGRect] {
        guard places.count == 2, fixed.count == 2, let one = fixed.firstIndex(where: { $0 != nil }), let size = fixed[one] else { return places }
        let left = places[0], right = places[1], gap = right.minX - left.maxX, all = left.union(right), rest = all.width - gap - size.width
        guard fixed[1 - one] == nil, rest > size.width else { return places }
        let own = CGRect(x: one == 0 ? all.minX : all.maxX - size.width, y: all.minY, width: size.width, height: size.height)
        let other = CGRect(x: one == 0 ? own.maxX + gap : all.minX, y: all.minY, width: rest, height: all.height)
        return one == 0 ? [own, other] : [other, own]
    }

    /// A window that keeps a size of its own stands in the middle of its place, or at its top left corner when it is larger.
    public static func settle(_ size: CGSize, in place: CGRect, area: CGRect) -> CGPoint {
        let x = size.width <= place.width ? place.midX - size.width / 2 : min(place.minX, area.maxX - size.width)
        let y = size.height <= place.height ? place.midY - size.height / 2 : min(place.minY, area.maxY - size.height)
        return CGPoint(x: max(area.minX, x).rounded(), y: max(area.minY, y).rounded())
    }

    /// The order in which a window is given its size and place, so that it shows no place in between: larger ones move first and then grow,
    /// smaller ones shrink first and then move.
    public static func sizeFirst(from now: CGRect, to place: CGRect) -> Bool { place.width < now.width || (place.width == now.width && place.height < now.height) }
}
