import CoreGraphics

/// Where the windows of a task stand: one that fills the screen, or two (on request three) beside each other. They go from the menu bar down to
/// the Dock, or to the edge of the screen where the Dock is hidden, and from side to side, and touch each other: no gap anywhere. The orb lies on
/// top of them; nothing is kept free for it (the user's own words, 26 Dec 2026, part 3). Never quarters. Counted from the top, as windows are.
public enum WindowLayout {
    /// From here on a screen shows three beside each other without being asked for it.
    static let three: CGFloat = 2400
    /// Narrower than this no app is easy to use beside another one.
    static let useful: CGFloat = 480
    /// As close as this is touching: some apps round their size to whole letters.
    static let touch: CGFloat = 2

    /// How many windows a screen shows side by side at most. `asked`: the person wants them all to be seen.
    public static func room(_ area: CGRect, asked: Bool = false) -> Int { area.width >= three || (asked && area.width >= 3 * useful) ? 3 : 2 }

    /// Do windows that need at least these widths fit beside each other?
    public static func fits(_ least: [CGFloat], in area: CGRect, asked: Bool = false) -> Bool {
        guard least.count > 1 else { return true }
        return least.count <= room(area, asked: asked) && least.map { max($0, useful) }.reduce(0, +) <= area.width
    }

    /// The columns for `count` windows, from left to right. `least`: how wide each has to be; the ones beside it give way.
    public static func places(_ count: Int, in area: CGRect, least: [CGFloat] = []) -> [CGRect] {
        guard count > 0 else { return [] }
        let even = (area.width / CGFloat(count)).rounded(.down)
        var widths = (0..<count).map { max(even, $0 < least.count ? least[$0].rounded(.up) : 0) }
        // What the wide ones take more comes from those that have room to give; a point left over goes to the last.
        var over = widths.reduce(0, +) - area.width
        for i in widths.indices.reversed() where over != 0 {
            let floor = max(useful, i < least.count ? least[i].rounded(.up) : 0), give = over > 0 ? min(over, max(0, widths[i] - floor)) : over
            widths[i] -= give
            over -= give
        }
        var x = area.minX
        return widths.map { w in defer { x += w }; return CGRect(x: max(area.minX, min(x, area.maxX - w)), y: area.minY, width: w, height: area.height) }
    }

    /// Two beside each other, one of them of a size that cannot change (Calculator) or no wider than this (System Settings): it keeps that size at
    /// its outer edge, and the other one takes all the rest.
    public static func beside(fixed: [CGSize?], _ places: [CGRect]) -> [CGRect] {
        guard places.count == 2, fixed.count == 2, let one = fixed.firstIndex(where: { $0 != nil }), let size = fixed[one] else { return places }
        let all = places[0].union(places[1]), rest = all.width - size.width
        guard fixed[1 - one] == nil, rest > size.width else { return places }
        let own = CGRect(x: one == 0 ? all.minX : all.maxX - size.width, y: all.minY, width: size.width, height: min(size.height, all.height))
        let other = CGRect(x: one == 0 ? own.maxX : all.minX, y: all.minY, width: rest, height: all.height)
        return one == 0 ? [own, other] : [other, own]
    }

    /// A window that keeps a size of its own: in the middle of its place from side to side, directly under the menu bar.
    public static func settle(_ size: CGSize, in place: CGRect, area: CGRect) -> CGPoint {
        let x = size.width <= place.width ? place.midX - size.width / 2 : min(place.minX, area.maxX - size.width)
        return CGPoint(x: max(area.minX, x).rounded(), y: area.minY)
    }

    /// A window that fits already is left where it is: from the menu bar to the Dock, and against a wall. That is also one of two halves.
    public static func fitsAlready(_ now: CGRect, in area: CGRect) -> Bool {
        abs(now.minY - area.minY) <= touch && abs(now.maxY - area.maxY) <= touch && now.width >= useful && now.minX >= area.minX - touch && now.maxX <= area.maxX + touch
            && (abs(now.minX - area.minX) <= touch || abs(now.maxX - area.maxX) <= touch)
    }

    /// The order in which a window is given its size and place, so that it shows no place in between: larger ones move first and then grow,
    /// smaller ones shrink first and then move.
    public static func sizeFirst(from now: CGRect, to place: CGRect) -> Bool { place.width < now.width || (place.width == now.width && place.height < now.height) }
}
