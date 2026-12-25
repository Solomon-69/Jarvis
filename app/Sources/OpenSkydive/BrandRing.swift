// The mark's shapes: a ring with eight soft petals and a rounded pointer. BrandPaint.swift paints them. Drawn for this
// project; colours are in BrandPalette.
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

    static func polar(_ r: CGFloat, _ deg: CGFloat) -> CGPoint {
        CGPoint(x: r * cos(deg * .pi / 180), y: r * sin(deg * .pi / 180))
    }

    /// The petal edge.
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

    /// The ring, in one piece. `notch`: shallower for the menu bar, where deep ones read as a gear.
    static func ring(notch: CGFloat = notch, inner: CGFloat = innerR) -> CGPath {
        petalEdge(notch: notch).subtracting(CGPath(ellipseIn: CGRect(x: -inner, y: -inner, width: 2 * inner, height: 2 * inner), transform: nil))
    }

    /// The pointer: a soft arrowhead, its tip up and to the left. The indent at its back is a curve, not a corner.
    static let pointer: CGPath = {
        var grow = CGAffineTransform(scaleX: 1.16, y: 1.16)
        let p = CGMutablePath()
        p.move(to: CGPoint(x: -78, y: -78))
        p.addLine(to: CGPoint(x: 88, y: -22))
        p.addArc(tangent1End: CGPoint(x: 4, y: 4), tangent2End: CGPoint(x: -22, y: 88), radius: 70)
        p.addLine(to: CGPoint(x: -22, y: 88))
        p.closeSubpath()
        return p.union(p.copy(strokingWithWidth: 62, lineCap: .round, lineJoin: .round, miterLimit: 10)).copy(using: &grow)!
    }()

    static let disc = CGRect(x: -140, y: -140, width: 280, height: 280)

    static func check(width: CGFloat = 37) -> CGPath {
        let p = CGMutablePath()
        p.addLines(between: [CGPoint(x: -64, y: 2), CGPoint(x: -16, y: 50), CGPoint(x: 66, y: -46)])
        return p.copy(strokingWithWidth: width, lineCap: .round, lineJoin: .round, miterLimit: 10)
    }
}
