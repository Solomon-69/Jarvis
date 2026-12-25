// The Open Skydive mark, drawn in Core Graphics: an open parachute canopy in sky-blue glass, four gores with a
// scalloped hem, and the white mouse pointer hanging under it as the jumper. While the command bar is open a white
// disc with a dark check takes the pointer's place. Drawn for this project; colours are in BrandPalette.
import AppKit

extension BrandMark {
    /// Mark radius in mark units; the mark is drawn in SVG coordinates (y down).
    static let R: CGFloat = 400
    /// Mark scale that fits the mark on the 824/1024 icon tile, before the 0.86 icon factor.
    static let markScale: CGFloat = 0.92
    static let space = CGColorSpace(name: CGColorSpace.sRGB)!

    static func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
        CGColor(srgbRed: CGFloat(hex >> 16 & 0xff) / 255, green: CGFloat(hex >> 8 & 0xff) / 255,
                blue: CGFloat(hex & 0xff) / 255, alpha: a)
    }

    static func gradient(_ stops: [(CGFloat, UInt32, CGFloat)]) -> CGGradient {
        CGGradient(colorsSpace: space, colors: stops.map { rgb($0.1, $0.2) } as CFArray, locations: stops.map { $0.0 })!
    }

    // MARK: Geometry

    /// The hem's height, the crown and the points where the gores meet the hem.
    private static let hemY: CGFloat = 0
    private static let crownAt = CGPoint(x: 0, y: -352)
    private static let hemX: [CGFloat] = [-372, -186, 0, 186, 372]
    /// Where the lines meet, at the pointer's top.
    private static let harness = CGPoint(x: 0, y: 176)

    /// The seam from the crown to hem point `i`, as the control points of a curve that follows the dome.
    private static func seam(_ i: Int) -> (CGPoint, CGPoint, CGPoint) {
        let x = hemX[i]
        return (CGPoint(x: x * 0.56, y: crownAt.y), CGPoint(x: x, y: -205), CGPoint(x: x, y: hemY))
    }

    /// One gore: down its left seam, along its scalloped hem, up its right seam.
    static func gore(_ i: Int) -> CGPath {
        let p = CGMutablePath(), l = seam(i), r = seam(i + 1)
        p.move(to: crownAt)
        p.addCurve(to: l.2, control1: l.0, control2: l.1)
        p.addQuadCurve(to: r.2, control: CGPoint(x: (l.2.x + r.2.x) / 2, y: hemY - 92))
        p.addCurve(to: crownAt, control1: r.1, control2: r.0)
        p.closeSubpath()
        return p
    }

    /// The pointer: a classic arrow with rounded corners, its tip at the harness.
    static let pointer: CGPath = {
        let p = CGMutablePath()
        p.addLines(between: [(-62, 128), (-62, 330), (-14, 288), (20, 366), (62, 348), (28, 272), (92, 268)].map { CGPoint(x: $0.0, y: $0.1) })
        p.closeSubpath()
        let round = p.copy(strokingWithWidth: 34, lineCap: .round, lineJoin: .round, miterLimit: 10)
        return p.union(round)
    }()

    static let disc = CGRect(x: -118, y: 128, width: 236, height: 236)

    static func check(width: CGFloat = 32) -> CGPath {
        let p = CGMutablePath()
        p.addLines(between: [CGPoint(x: -54, y: 246), CGPoint(x: -12, y: 290), CGPoint(x: 56, y: 208)])
        return p.copy(strokingWithWidth: width, lineCap: .round, lineJoin: .round, miterLimit: 10)
    }

    // MARK: Drawing

    /// The pointer in `color`, or for `check` a disc in that colour with the check cut out in `on`.
    static func drawCentre(_ ctx: CGContext, check isCheck: Bool, color: UInt32 = 0xffffff, on: UInt32 = BrandPalette.ink) {
        ctx.setFillColor(rgb(color))
        guard isCheck else { ctx.addPath(pointer); ctx.fillPath(); return }
        ctx.fillEllipse(in: disc)
        ctx.addPath(check())
        ctx.setFillColor(rgb(on))
        ctx.fillPath()
    }

    /// The canopy alone in one colour, for the menu-bar template; `gap` parts the gores.
    static func fillCanopy(_ ctx: CGContext, gap: CGFloat) {
        for i in 0..<4 { ctx.addPath(gore(i)); ctx.fillPath() }
        ctx.setBlendMode(.clear)
        ctx.setLineWidth(gap)
        for i in 1...3 { strokeSeam(ctx, i) }
        ctx.setBlendMode(.normal)
    }

    private static func strokeSeam(_ ctx: CGContext, _ i: Int) {
        let s = seam(i)
        ctx.move(to: crownAt)
        ctx.addCurve(to: s.2, control1: s.0, control2: s.1)
        ctx.strokePath()
    }

    /// The whole mark centred on (0,0) in the current (y-down) coordinates. `light`: on a white tile, so the crown is
    /// sky blue instead of white and the pointer is ink. `lines`: the thin lines, left out at small sizes.
    static func drawMark(_ ctx: CGContext, check isCheck: Bool = false, light: Bool = false, lines: Bool = true) {
        if lines {
            ctx.setStrokeColor(rgb(light ? BrandPalette.hem : BrandPalette.canopyLight, light ? 0.75 : 0.6))
            ctx.setLineWidth(9)
            ctx.setLineCap(.round)
            let foot = isCheck ? CGPoint(x: 0, y: disc.minY + 6) : harness
            for x in hemX { ctx.move(to: CGPoint(x: x * 0.985, y: hemY + 2)); ctx.addLine(to: CGPoint(x: x * 0.06, y: foot.y)); ctx.strokePath() }
        }
        for i in 0..<4 {
            let outer = i == 0 || i == 3
            ctx.saveGState()
            ctx.addPath(gore(i))
            ctx.clip()
            let stops: [(CGFloat, UInt32, CGFloat)] = light
                ? [(0, BrandPalette.canopyLight, 1), (0.4, BrandPalette.canopy, 1), (1, outer ? BrandPalette.hemDeep : BrandPalette.hem, 1)]
                : [(0, BrandPalette.crown, 1), (outer ? 0.3 : 0.42, outer ? BrandPalette.canopyLight : 0xe9f8ff, 1),
                   (outer ? 0.62 : 0.74, BrandPalette.canopy, 1), (1, outer ? BrandPalette.hemDeep : BrandPalette.hem, 1)]
            // From a light spot left of the crown, so each gore shades like a lit dome.
            ctx.drawRadialGradient(gradient(stops), startCenter: CGPoint(x: -70, y: -330), startRadius: 0,
                                   endCenter: CGPoint(x: 0, y: -330), endRadius: outer ? 500 : 372, options: [.drawsAfterEndLocation])
            // A bright rim just inside the hem and the crown, the glass edge.
            ctx.addPath(gore(i))
            ctx.setStrokeColor(rgb(0xffffff, light ? 0.35 : 0.28))
            ctx.setLineWidth(14)
            ctx.strokePath()
            ctx.restoreGState()
        }
        // The seams part the gores, showing the tile through them.
        ctx.setBlendMode(.clear)
        ctx.setLineWidth(15)
        for i in 1...3 { strokeSeam(ctx, i) }
        ctx.setBlendMode(.normal)
        drawCentre(ctx, check: isCheck, color: light ? BrandPalette.ink : 0xffffff, on: light ? 0xffffff : BrandPalette.ink)
    }
}
