import CoreGraphics

/// Where the windows of a task stand: one frame on every screen, the same narrow gap all round and between them. The place under the
/// pill of the orb stays free the whole time, so that no window has to jump when it comes. Counted from the top, as windows are.
public enum WindowLayout {
    /// A screen this wide has room for more air, and for four windows.
    static let wide: CGFloat = 1900, most: CGFloat = 1600, pair: CGFloat = 2016, main: CGFloat = 0.6

    public static func gap(_ area: CGRect) -> CGFloat { area.width >= wide ? 16 : 8 }

    /// The part of `area` (what the menu bar and the Dock leave free) that windows may take. `under`: how far down the pill reaches.
    public static func frame(_ area: CGRect, under: CGFloat?, count: Int) -> CGRect {
        let g = gap(area), top = max(area.minY + g, (under ?? area.minY) + g)
        var f = CGRect(x: area.minX + g, y: top, width: area.width - 2 * g, height: area.maxY - g - top)
        let limit = area.width < wide ? f.width : count == 1 ? most : count == 2 ? pair : f.width
        if f.width > limit { f.origin.x = (area.midX - limit / 2).rounded(); f.size.width = limit }
        return f
    }

    /// The places for `count` windows, the main one first. A MacBook holds three; a fourth stands on the older one at the side.
    /// `least`: how large each one has to be, for apps whose windows do not go smaller; the one beside or above it gives way.
    public static func places(_ count: Int, in area: CGRect, under: CGFloat?, least: [CGSize] = []) -> [CGRect] {
        guard count > 0 else { return [] }
        let g = gap(area), f = frame(area, under: under, count: count)
        if count == 1 { return [f] }
        if count == 2 {
            let all = f.width - g, half = (all / 2).rounded(.down), l = least.first?.width ?? 0, r = least.dropFirst().first?.width ?? 0
            let right = r > half ? min(r, all - max(l, all / 4)) : l > half ? max(all - l, all / 4) : half
            return [CGRect(x: f.minX, y: f.minY, width: all - right, height: f.height), CGRect(x: f.maxX - right, y: f.minY, width: right, height: f.height)]
        }
        let h = ((f.height - g) / 2).rounded(.down)
        if count >= 4, area.width >= wide {
            let w = ((f.width - g) / 2).rounded(.down), xs = [f.minX, f.maxX - w], ys = [f.minY, f.maxY - h]
            let four = [CGPoint(x: xs[0], y: ys[0]), CGPoint(x: xs[1], y: ys[0]), CGPoint(x: xs[0], y: ys[1]), CGPoint(x: xs[1], y: ys[1])].map { CGRect(origin: $0, size: CGSize(width: w, height: h)) }
            return four + (4..<max(4, count)).map { four[1 + ($0 - 4) % 3] }
        }
        let wants = least.dropFirst().map(\.width).max() ?? 0, side = max(f.width - g - ((f.width - g) * main).rounded(.down), min(wants, (f.width - g) * 0.55)), big = f.width - g - side
        let tall = [1, 3].map { least.count > $0 ? least[$0].height : 0 }.max()!, low = least.count > 2 ? least[2].height : 0, room = f.height - g
        let lower = low > h ? min(low, room * 0.75) : tall > h ? max(room - tall, room * 0.25) : h, upper = low > h || tall > h ? room - lower : h
        let two = [CGRect(x: f.maxX - side, y: f.minY, width: side, height: upper), CGRect(x: f.maxX - side, y: f.maxY - lower, width: side, height: lower)]
        return [CGRect(x: f.minX, y: f.minY, width: big, height: f.height)] + (1..<count).map { two[($0 - 1) % 2] }
    }

    /// A window that keeps a size of its own stands in the middle of its place, or at its top left corner when it is larger.
    public static func settle(_ size: CGSize, in place: CGRect, area: CGRect) -> CGPoint {
        let x = size.width <= place.width ? place.midX - size.width / 2 : min(place.minX, area.maxX - size.width)
        let y = size.height <= place.height ? place.midY - size.height / 2 : min(place.minY, area.maxY - size.height)
        return CGPoint(x: max(area.minX, x).rounded(), y: max(area.minY, y).rounded())
    }
}
