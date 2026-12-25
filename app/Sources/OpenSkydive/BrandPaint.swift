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

    /// Which part of the mark a picture for the corner holds.
    enum Part { case all, ring, pointer }

    /// The mark with nothing round it, `d` points across. `.pointer` is the black hole with the pointer on it, `.ring` the ring over it.
    static func companionImage(diameter d: CGFloat, part: Part = .all) -> NSImage {
        image(size: CGSize(width: d, height: d)) { ctx, r in
            enterMark(ctx, center: CGPoint(x: r.midX, y: r.midY), scale: d / (2 * R + 40))
            if part == .ring { drawRing(ctx) }
            guard part != .ring else { return }
            // The hole is black, as on the icon: nothing of the screen shows through the mark. It reaches a little under the ring.
            ctx.setFillColor(rgb(0x111213))
            ctx.fillEllipse(in: CGRect(x: -innerR - 6, y: -innerR - 6, width: 2 * innerR + 12, height: 2 * innerR + 12))
            if part == .all { drawRing(ctx) }
            drawPointer(ctx)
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
