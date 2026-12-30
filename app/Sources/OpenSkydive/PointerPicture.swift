// The moving pointer's picture, in one place: the app's pointer (BluePointer, SecondPointer) and the one on the drawing board
// (draw/Sources/JarvisDraw/PointerPicture.swift is a link to this file) are the same. It needs nothing else of the app.
import AppKit

/// The five colours of a mark, from its lit side to its deep side, and its shadow (BrandPalette).
struct PointerPaint { let tip, sky, azure, tail, shadow: UInt32 }

enum BrandMark {
    static func image(size: CGSize, draw: @escaping (CGContext, CGRect) -> Void) -> NSImage {
        NSImage(size: size, flipped: false) { rect in
            guard let ctx = NSGraphicsContext.current?.cgContext else { return false }
            draw(ctx, rect)
            return true
        }
    }

    static let space = CGColorSpace(name: CGColorSpace.sRGB)!

    static func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
        CGColor(srgbRed: CGFloat(hex >> 16 & 0xff) / 255, green: CGFloat(hex >> 8 & 0xff) / 255,
                blue: CGFloat(hex & 0xff) / 255, alpha: a)
    }

    static func gradient(_ stops: [(CGFloat, UInt32, CGFloat)]) -> CGGradient {
        CGGradient(colorsSpace: space, colors: stops.map { rgb($0.1, $0.2) } as CFArray, locations: stops.map { $0.0 })!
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

    /// The moving pointer (BluePointer): the same arrowhead as a drop of sky, no outline. Paler at the tip, deeper at the tail, a soft
    /// light along the upper edge inside it, and a shadow that keeps it readable on white and on black. `tip` from the top left, in points.
    static func pointerImage(size: CGSize, tip: CGPoint, paint: PointerPaint) -> NSImage {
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
