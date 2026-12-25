// How the mark is painted (its shapes are in BrandRing.swift): one unbroken ring of sky, pale above and deep below, and a white pointer
// in the hole. The corner of the screen shows the same mark with nothing round it, in two parts, so its colours can travel round the
// ring while the app works (BlobView).
import AppKit

extension BrandMark {
    /// The ring's colours from its lit side to its deep side.
    static func ringStops(light: Bool = false) -> [(CGFloat, UInt32, CGFloat)] {
        [(0, light ? 0xb4e6ff : BrandPalette.white, 1), (0.22, BrandPalette.pale, 1), (0.48, BrandPalette.sky, 1),
         (0.74, BrandPalette.azure, 1), (1, BrandPalette.deep, 1)]
    }

    static func drawRing(_ ctx: CGContext, light: Bool = false) {
        ctx.saveGState()
        ctx.addPath(ring())
        ctx.clip()
        ctx.drawLinearGradient(gradient(ringStops(light: light)), start: CGPoint(x: 110, y: -R), end: CGPoint(x: -40, y: R),
                               options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        ctx.restoreGState()
    }

    static func drawPointer(_ ctx: CGContext, color: UInt32 = 0xffffff) {
        ctx.addPath(pointer)
        ctx.setFillColor(rgb(color))
        ctx.fillPath()
    }

    /// The whole mark centred on (0,0) in the current (y-down) coordinates. `light`: on a white tile, so the pointer is ink.
    /// No rim, gloss or light of its own: the tile's light is the only one.
    static func drawMark(_ ctx: CGContext, light: Bool = false) {
        drawRing(ctx, light: light)
        drawPointer(ctx, color: light ? BrandPalette.ink : 0xffffff)
    }

    // MARK: The mark by itself

    /// The arrow on the orb, round (0,0) in its drawing's units (y down): two long sides, a soft inner corner, everything rounded.
    static let orbArrow: CGPath = {
        let p = CGMutablePath()
        p.move(to: CGPoint(x: -78, y: -78))
        p.addLine(to: CGPoint(x: 88, y: -22))
        p.addArc(tangent1End: CGPoint(x: 4, y: 4), tangent2End: CGPoint(x: -22, y: 88), radius: 70)
        p.addLine(to: CGPoint(x: -22, y: 88))
        p.closeSubpath()
        return p.union(p.copy(strokingWithWidth: 62, lineCap: .round, lineJoin: .round, miterLimit: 10))
    }()

    /// The mark with nothing round it, `d` points across, standing still.
    static func companionImage(diameter d: CGFloat) -> NSImage {
        let orb = OrbShader.shared?.still(OrbLook(), px: Int(d * 2))
        return image(size: CGSize(width: d, height: d)) { ctx, r in
            if let orb { ctx.draw(orb, in: r) } else { ctx.setFillColor(rgb(BrandPalette.sky)); ctx.fillEllipse(in: r.insetBy(dx: d * 0.04, dy: d * 0.04)) }
            ctx.translateBy(x: r.midX, y: r.midY)
            ctx.scaleBy(x: d / 630, y: -d / 630)
            ctx.setShadow(offset: CGSize(width: 0, height: -d * 0.012), blur: d * 0.07, color: rgb(0x03143c, 0.42))
            ctx.addPath(orbArrow)
            ctx.setFillColor(.white)
            ctx.fillPath()
        }
    }

    /// The moving pointer (BluePointer): the same arrowhead as a drop of sky, no outline. Paler at the tip, deeper at the tail, a soft
    /// light along the upper edge inside it, and a shadow that keeps it readable on white and on black. `tip` from the top left, in points.
    static func pointerImage(size: CGSize, tip: CGPoint) -> NSImage {
        image(size: size) { ctx, r in
            let box = pointer.boundingBoxOfPath, scale = (r.width - 2 * tip.x) / box.width
            ctx.translateBy(x: tip.x, y: r.height - tip.y)
            ctx.scaleBy(x: scale, y: -scale)
            ctx.translateBy(x: -box.minX, y: -box.minY)
            ctx.saveGState()
            ctx.setShadow(offset: CGSize(width: 0, height: -2), blur: 5, color: rgb(0x03204a, 0.5))
            ctx.addPath(pointer)
            ctx.setFillColor(rgb(BrandPalette.azure))
            ctx.fillPath()
            ctx.restoreGState()
            ctx.addPath(pointer)
            ctx.clip()
            let from = CGPoint(x: box.minX, y: box.minY), to = CGPoint(x: box.maxX * 0.8, y: box.maxY * 0.8)
            let open: CGGradientDrawingOptions = [.drawsBeforeStartLocation, .drawsAfterEndLocation]
            ctx.drawLinearGradient(gradient([(0, 0xa6e4ff, 1), (0.45, BrandPalette.sky, 1), (1, 0x0f74ff, 1)]), start: from, end: to, options: open)
            // Light from above inside the drop: a pale edge that fades towards the tail.
            ctx.addPath(pointer.subtracting(pointer.copy(using: [CGAffineTransform(translationX: 10, y: 14)])!))
            ctx.clip()
            ctx.drawLinearGradient(gradient([(0, 0xffffff, 0.75), (0.6, 0xffffff, 0.1), (1, 0xffffff, 0)]), start: from, end: to, options: open)
        }
    }
}
