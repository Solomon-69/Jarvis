// How the mark is painted (its shapes are in BrandRing.swift): the mark with nothing round it, and the moving pointer.
import AppKit

extension BrandMark {
    // MARK: The mark by itself

    /// The mark with nothing round it, `d` points across, standing still.
    static func companionImage(diameter d: CGFloat) -> NSImage {
        let guest = BrandTheme.shared.guest, key = "\(d) \(guest.rawValue)"
        if let made = companions[key] { return made }
        let new = companion(d, guest)
        companions[key] = new
        return new
    }
    /// Drawn once for each size and colour: a view that shows it is made again many times a second.
    private static var companions = [String: NSImage]()

    private static func companion(_ d: CGFloat, _ guest: BrandTheme.Guest) -> NSImage {
        let plain = BrandPalette.mark.sky
        let orb = OrbShader.shared?.still(OrbLook(warm: guest.warm), px: Int(d * 2))
        return image(size: CGSize(width: d, height: d)) { ctx, r in
            if let orb { ctx.draw(orb, in: r) } else { ctx.setFillColor(rgb(plain)); ctx.fillEllipse(in: r.insetBy(dx: d * 0.04, dy: d * 0.04)) }
            ctx.translateBy(x: r.midX, y: r.midY)
            ctx.scaleBy(x: d / 630, y: -d / 630)
            drawOrbArrow(ctx, blur: d * 0.07, drop: d * 0.012, claude: guest == .claude)
        }
    }

    /// The moving pointer (BluePointer): the same arrowhead as a drop of sky, no outline. Paler at the tip, deeper at the tail, a soft
    /// light along the upper edge inside it, and a shadow that keeps it readable on white and on black. `tip` from the top left, in points.
    static func pointerImage(size: CGSize, tip: CGPoint, paint: BrandPalette.Mark) -> NSImage {
        image(size: size) { ctx, r in
            let box = pointer.boundingBoxOfPath, scale = (r.width - 2 * tip.x) / box.width
            ctx.translateBy(x: tip.x, y: r.height - tip.y)
            ctx.scaleBy(x: scale, y: -scale)
            ctx.translateBy(x: -box.minX, y: -box.minY)
            ctx.saveGState()
            ctx.setShadow(offset: CGSize(width: 0, height: -tip.x * 0.4), blur: tip.x, color: rgb(paint.shadow, 0.5))
            ctx.addPath(pointer)
            ctx.setFillColor(rgb(paint.azure))
            ctx.fillPath()
            ctx.restoreGState()
            ctx.addPath(pointer)
            ctx.clip()
            let from = CGPoint(x: box.minX, y: box.minY), to = CGPoint(x: box.maxX * 0.8, y: box.maxY * 0.8)
            let open: CGGradientDrawingOptions = [.drawsBeforeStartLocation, .drawsAfterEndLocation]
            ctx.drawLinearGradient(gradient([(0, paint.tip, 1), (0.45, paint.sky, 1), (1, paint.tail, 1)]), start: from, end: to, options: open)
            // Light from above inside the drop: a pale edge that fades towards the tail.
            ctx.addPath(pointer.subtracting(pointer.copy(using: [CGAffineTransform(translationX: 10, y: 14)])!))
            ctx.clip()
            ctx.drawLinearGradient(gradient([(0, 0xffffff, 0.75), (0.6, 0xffffff, 0.1), (1, 0xffffff, 0)]), start: from, end: to, options: open)
        }
    }
}
