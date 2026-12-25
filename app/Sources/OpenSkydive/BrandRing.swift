// The mark, drawn in Core Graphics: a sky-blue glass bloom with eight soft petals, opened into a ring by two diagonal
// cuts, a faint light inside it and a rounded pointer in the middle. While the command bar is open a white disc with a
// dark check takes the pointer's place. Drawn for this project; colours are in BrandPalette.
import AppKit

extension BrandMark {
    /// Mark radius in mark units; the mark is drawn in SVG coordinates (y down).
    static let R: CGFloat = 400
    /// Mark scale that fits the mark on the 824/1024 icon tile, before the 0.86 icon factor.
    static let markScale: CGFloat = 0.93
    static let space = CGColorSpace(name: CGColorSpace.sRGB)!

    static func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
        CGColor(srgbRed: CGFloat(hex >> 16 & 0xff) / 255, green: CGFloat(hex >> 8 & 0xff) / 255,
                blue: CGFloat(hex & 0xff) / 255, alpha: a)
    }

    static func gradient(_ stops: [(CGFloat, UInt32, CGFloat)]) -> CGGradient {
        CGGradient(colorsSpace: space, colors: stops.map { rgb($0.1, $0.2) } as CFArray, locations: stops.map { $0.0 })!
    }

    // MARK: Geometry

    private static let petals: CGFloat = 8
    /// How far the notch between two petals goes in, as a part of R.
    private static let notch: CGFloat = 0.085
    static let innerR: CGFloat = 256
    static let cutWidth: CGFloat = 26

    static func polar(_ r: CGFloat, _ deg: CGFloat) -> CGPoint {
        CGPoint(x: r * cos(deg * .pi / 180), y: r * sin(deg * .pi / 180))
    }

    /// The petal edge; a notch sits on each end of both cuts (45° and 225°).
    static let bloom = petalEdge(notch: notch)

    static func petalEdge(notch: CGFloat) -> CGPath {
        let p = CGMutablePath()
        for i in 0..<720 {
            let deg = CGFloat(i) / 2, c = cos((deg - 22.5) * petals / 2 * .pi / 180), soft: CGFloat = 0.012
            let wave = (sqrt(c * c + soft) - sqrt(soft)) / (sqrt(1 + soft) - sqrt(soft)) // notches with a small round bottom
            let at = polar(R * (1 - notch * (1 - wave)), deg)
            i == 0 ? p.move(to: at) : p.addLine(to: at)
        }
        p.closeSubpath()
        return p
    }

    static let hole = CGRect(x: -innerR, y: -innerR, width: 2 * innerR, height: 2 * innerR)

    /// Both cuts as one band through the centre, on the pointer's diagonal.
    static func cuts(width: CGFloat) -> CGPath {
        let p = CGMutablePath(), b = polar(R + 60, 45), n = polar(width / 2, 135)
        p.addLines(between: [CGPoint(x: -b.x + n.x, y: -b.y + n.y), CGPoint(x: b.x + n.x, y: b.y + n.y),
                             CGPoint(x: b.x - n.x, y: b.y - n.y), CGPoint(x: -b.x - n.x, y: -b.y - n.y)])
        p.closeSubpath()
        return p
    }

    /// The two half rings, their corners at the cuts rounded. `notch`: shallower for the menu bar, where deep ones read as a gear.
    static func ring(cut: CGFloat = cutWidth, notch: CGFloat = notch) -> CGPath {
        let halves = petalEdge(notch: notch).subtracting(CGPath(ellipseIn: hole, transform: nil)).subtracting(cuts(width: cut)), corner: CGFloat = 44
        let core = halves.subtracting(halves.copy(strokingWithWidth: corner, lineCap: .round, lineJoin: .round, miterLimit: 10))
        return core.union(core.copy(strokingWithWidth: corner, lineCap: .round, lineJoin: .round, miterLimit: 10))
    }

    /// The pointer: a soft arrowhead, its tip up and to the left on the cuts' diagonal.
    static let pointer: CGPath = {
        let p = CGMutablePath()
        p.addLines(between: [(-78, -78), (88, -22), (14, 14), (-22, 88)].map { CGPoint(x: $0.0, y: $0.1) })
        p.closeSubpath()
        return p.union(p.copy(strokingWithWidth: 62, lineCap: .round, lineJoin: .round, miterLimit: 10))
    }()

    static let disc = CGRect(x: -140, y: -140, width: 280, height: 280)

    static func check(width: CGFloat = 37) -> CGPath {
        let p = CGMutablePath()
        p.addLines(between: [CGPoint(x: -64, y: 2), CGPoint(x: -16, y: 50), CGPoint(x: 66, y: -46)])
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

    /// The whole mark centred on (0,0) in the current (y-down) coordinates. `light`: on a white tile, so the pointer is
    /// ink. `glass`: the inner light and the rim, left out at small sizes.
    static func drawMark(_ ctx: CGContext, check isCheck: Bool = false, light: Bool = false, glass: Bool = true) {
        if glass {
            // The light inside: strongest at the ring, gone behind the pointer.
            ctx.drawRadialGradient(gradient([(0, BrandPalette.sky, 0), (0.45, BrandPalette.sky, light ? 0.10 : 0.12), (1, BrandPalette.sky, light ? 0.42 : 0.5)]),
                                   startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: innerR, options: [])
        }
        let shape = ring()
        ctx.saveGState()
        ctx.addPath(shape)
        ctx.clip()
        // Pale above, deep below, like one lit piece of glass…
        ctx.drawLinearGradient(gradient([(0, light ? 0xb4e6ff : BrandPalette.white, 1), (0.22, BrandPalette.pale, 1), (0.48, BrandPalette.sky, 1),
                                         (0.74, BrandPalette.azure, 1), (1, BrandPalette.deep, 1)]),
                               start: CGPoint(x: 110, y: -R), end: CGPoint(x: -40, y: R), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        // …with a clear blue band at each cut, so the halves read as two pieces that meet.
        for (deg, colour, strength) in [(CGFloat(45), BrandPalette.deep, CGFloat(0.6)), (225, BrandPalette.sky, 0.8)] {
            let c = polar(330, deg)
            ctx.drawRadialGradient(gradient([(0, colour, strength), (1, colour, 0)]), startCenter: c, startRadius: 0,
                                   endCenter: c, endRadius: 240, options: [])
        }
        if glass {
            ctx.addPath(shape)
            ctx.setStrokeColor(rgb(0xffffff, light ? 0.4 : 0.5))
            ctx.setLineWidth(13)
            ctx.strokePath()
        }
        ctx.restoreGState()
        drawCentre(ctx, check: isCheck, color: light ? BrandPalette.ink : 0xffffff, on: light ? 0xffffff : BrandPalette.ink)
    }
}
