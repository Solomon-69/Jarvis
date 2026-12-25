// The arrow on the orb: one shape and one paint for the Dock icon, the app's own pictures and the live mark in the corner.
// Milky glass: soft white at the tip fading to pale sky blue at the tail, a little of the sky showing through, a lighter upper edge.
import AppKit

extension BrandMark {
    /// Round (0,0) in the orb's drawing units (y down): two long sides, a soft inner corner, everything rounded.
    static let orbArrow: CGPath = {
        let p = CGMutablePath()
        p.move(to: CGPoint(x: -78, y: -78))
        p.addLine(to: CGPoint(x: 88, y: -22))
        p.addArc(tangent1End: CGPoint(x: 4, y: 4), tangent2End: CGPoint(x: -22, y: 88), radius: 70)
        p.addLine(to: CGPoint(x: -22, y: 88))
        p.closeSubpath()
        return p.union(p.copy(strokingWithWidth: 62, lineCap: .round, lineJoin: .round, miterLimit: 10))
    }()

    /// The inside of the arrow's upper edge, where the light catches the frost.
    static let orbArrowEdge: CGPath = orbArrow.subtracting(orbArrow.copy(using: [CGAffineTransform(translationX: 5, y: 8)])!)

    /// From the tip to the tail.
    static let milk: [(CGFloat, UInt32, CGFloat)] = [(0, 0xfbfeff, 1), (0.42, 0xe2f4ff, 0.98), (1, 0xb2e0ff, 0.95)]
    /// The same frost over Claude's orange.
    static let warmMilk: [(CGFloat, UInt32, CGFloat)] = [(0, 0xfffdfb, 1), (0.42, 0xffeee4, 0.98), (1, 0xffcfb6, 0.95)]
    static let milkFrom = CGPoint(x: -96, y: -100), milkTo = CGPoint(x: 62, y: 92)
    static let arrowShadow = rgb(0x03143c, 0.46), warmShadow = rgb(0x3c1403, 0.46)

    /// Paints the arrow in the current drawing units (y down). `blur` and `drop` are the shadow's, in pixels of the picture.
    static func drawOrbArrow(_ ctx: CGContext, blur: CGFloat, drop: CGFloat, claude: Bool = false) {
        let open: CGGradientDrawingOptions = [.drawsBeforeStartLocation, .drawsAfterEndLocation]
        ctx.saveGState()
        ctx.setShadow(offset: CGSize(width: 0, height: -drop), blur: blur, color: claude ? warmShadow : arrowShadow)
        ctx.beginTransparencyLayer(auxiliaryInfo: nil)
        ctx.addPath(orbArrow)
        ctx.clip()
        ctx.drawLinearGradient(gradient(claude ? warmMilk : milk), start: milkFrom, end: milkTo, options: open)
        ctx.addPath(orbArrowEdge)
        ctx.clip()
        ctx.drawLinearGradient(gradient([(0, 0xffffff, 0.55), (1, 0xffffff, 0.12)]), start: milkFrom, end: milkTo, options: open)
        ctx.endTransparencyLayer()
        ctx.restoreGState()
    }
}
