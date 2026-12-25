// Brand drawing: the app icon, its open state, the menu bar image, the companion glyph and the tiles the app shows of
// itself, all from the one mark in BrandRing.swift. app/build.sh writes them into the bundle with
// `--render-brand <dir>`; without the files the app draws them itself. Pure Core Graphics, so it works offscreen.
import AppKit

enum BrandMark {
    /// Moves the origin to `c` and scales mark units by `scale`, y pointing down as in an SVG.
    static func enterMark(_ ctx: CGContext, center c: CGPoint, scale: CGFloat) {
        ctx.translateBy(x: c.x, y: c.y)
        ctx.scaleBy(x: scale, y: -scale)
    }

    static func image(size: CGSize, draw: @escaping (CGContext, CGRect) -> Void) -> NSImage {
        NSImage(size: size, flipped: false) { rect in
            guard let ctx = NSGraphicsContext.current?.cgContext else { return false }
            draw(ctx, rect)
            return true
        }
    }

    /// The mark on its own layer, so its seams cut through the mark and not through the tile under it.
    private static func layer(_ ctx: CGContext, _ draw: () -> Void) {
        ctx.beginTransparencyLayer(auxiliaryInfo: nil)
        draw()
        ctx.endTransparencyLayer()
    }

    /// The icon: a tile on the 824/1024 grid with a soft bevel inside its edge. `tileOnly`: the tile fills the image,
    /// for the app's own surfaces (Settings sidebar, What's New).
    static func appIcon(size: CGFloat, check: Bool = false, light: Bool = false, tileOnly: Bool = false) -> NSImage {
        image(size: CGSize(width: size, height: size)) { ctx, r in
            let u = r.width / (tileOnly ? 824 : 1024), tileRect = tileOnly ? r : r.insetBy(dx: 100 * u, dy: 100 * u)
            let tile = CGPath(roundedRect: tileRect, cornerWidth: 185 * u, cornerHeight: 185 * u, transform: nil)
            if !tileOnly {
                ctx.saveGState()
                ctx.setShadow(offset: CGSize(width: 0, height: -10 * u), blur: 20 * u, color: rgb(0, 0.3))
                ctx.addPath(tile)
                ctx.setFillColor(rgb(light ? 0xffffff : 0x111213))
                ctx.fillPath()
                ctx.restoreGState()
            }
            ctx.saveGState()
            ctx.addPath(tile)
            ctx.clip()
            ctx.drawLinearGradient(light ? gradient([(0, 0xffffff, 1), (1, 0xf1f5f9, 1)]) : gradient([(0, 0x17191c, 1), (1, 0x101113, 1)]),
                                   start: CGPoint(x: 0, y: tileRect.maxY), end: CGPoint(x: 0, y: tileRect.minY), options: [])
            ctx.addPath(tile)
            ctx.setStrokeColor(rgb(light ? 0xd5dae0 : 0x7a7a7a, 0.8))
            ctx.setLineWidth(14 * u)
            ctx.strokePath()
            layer(ctx) {
                enterMark(ctx, center: CGPoint(x: r.midX, y: r.midY), scale: u * 0.86 * markScale)
                drawMark(ctx, check: check, light: light)
            }
            ctx.restoreGState()
            ctx.addPath(tile)
            ctx.setStrokeColor(rgb(light ? 0xc4cad1 : 0x9a9a9a, 0.9))
            ctx.setLineWidth(max(0.5, 2 * u))
            ctx.strokePath()
        }
    }

    /// Menu-bar template: the ring and the pointer in one colour.
    static func menuBarImage() -> NSImage {
        if let img = Bundle.main.image(forResource: "MenuBarTemplate") {
            img.isTemplate = true
            return img
        }
        let img = drawnMenuBarImage()
        img.isTemplate = true
        return img
    }

    static func drawnMenuBarImage() -> NSImage {
        image(size: CGSize(width: 18, height: 18)) { ctx, r in
            layer(ctx) {
                enterMark(ctx, center: CGPoint(x: r.midX, y: r.midY), scale: 0.5 * 16.8 / R)
                ctx.setFillColor(.black)
                ctx.addPath(ring(cut: 64, notch: 0.05))
                ctx.fillPath()
                ctx.scaleBy(x: 1.18, y: 1.18) // larger than in the icon, so it reads at 18 points
                ctx.addPath(pointer)
                ctx.fillPath()
            }
        }
    }

    /// Cursor-companion glyph: the mark on a dark coin.
    static func companionImage(diameter d: CGFloat) -> NSImage {
        if let img = Bundle.main.image(forResource: "companion-256") { return img }
        return drawnCompanion(diameter: d)
    }

    static func drawnCompanion(diameter d: CGFloat) -> NSImage {
        image(size: CGSize(width: d, height: d)) { ctx, r in
            ctx.saveGState()
            ctx.setFillColor(rgb(0x141516))
            ctx.fillEllipse(in: r.insetBy(dx: d * 0.02, dy: d * 0.02))
            layer(ctx) {
                enterMark(ctx, center: CGPoint(x: r.midX, y: r.midY), scale: d / 1024 * 0.9)
                drawMark(ctx)
            }
            ctx.restoreGState()
        }
    }

    /// The moving pointer (BluePointer): the mark's arrowhead in the same light, pale at the tip and blue at the tail,
    /// with a white edge so it shows on any background. `tip` from the top left, in points.
    static func pointerImage(size: CGSize, tip: CGPoint) -> NSImage {
        image(size: size) { ctx, r in
            let box = pointer.boundingBoxOfPath, scale = (r.width - 2 * tip.x) / box.width
            ctx.translateBy(x: tip.x, y: r.height - tip.y)
            ctx.scaleBy(x: scale, y: -scale)
            ctx.translateBy(x: -box.minX, y: -box.minY)
            ctx.saveGState()
            ctx.setShadow(offset: CGSize(width: 0, height: -1.2), blur: 3, color: rgb(0x06264d, 0.38))
            ctx.addPath(pointer.union(pointer.copy(strokingWithWidth: 26, lineCap: .round, lineJoin: .round, miterLimit: 10)))
            ctx.setFillColor(rgb(0xffffff))
            ctx.fillPath()
            ctx.restoreGState()
            ctx.addPath(pointer)
            ctx.clip()
            ctx.drawLinearGradient(gradient([(0, 0x8ad8ff, 1), (0.5, BrandPalette.sky, 1), (1, 0x1593ff, 1)]),
                                   start: CGPoint(x: box.minX, y: box.minY), end: CGPoint(x: box.maxX * 0.8, y: box.maxY * 0.8),
                                   options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        }
    }

    // MARK: Files

    private static func write(_ image: NSImage, pixels px: Int, to url: URL) throws {
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8,
                                   samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                   colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        image.draw(in: NSRect(x: 0, y: 0, width: px, height: px))
        NSGraphicsContext.restoreGraphicsState()
        try rep.representation(using: .png, properties: [:])!.write(to: url)
    }

    /// Writes AppIcon.iconset (16…1024 px) for iconutil.
    static func writeIconset(to dir: URL) throws {
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        for base in [16, 32, 128, 256, 512] {
            for scale in [1, 2] {
                let px = base * scale
                let name = scale == 1 ? "icon_\(base)x\(base).png" : "icon_\(base)x\(base)@2x.png"
                try write(appIcon(size: CGFloat(px), light: true), pixels: px, to: dir.appendingPathComponent(name))
            }
        }
    }

    /// Writes every brand file the bundle carries into `dir`, and the iconset next to them.
    static func writeBrand(to dir: URL) throws {
        try writeIconset(to: dir.appendingPathComponent("AppIcon.iconset"))
        for (name, light) in [("light", true), ("dark", false)] {
            try write(appIcon(size: 1024, check: true, light: light), pixels: 1024, to: dir.appendingPathComponent("AppIconOpen-\(name).png"))
            try write(appIcon(size: 512, light: light, tileOnly: true), pixels: 512, to: dir.appendingPathComponent("AppTile-\(name).png"))
        }
        try write(drawnCompanion(diameter: 256), pixels: 256, to: dir.appendingPathComponent("companion-256.png"))
        try write(drawnMenuBarImage(), pixels: 18, to: dir.appendingPathComponent("MenuBarTemplate.png"))
        try write(drawnMenuBarImage(), pixels: 36, to: dir.appendingPathComponent("MenuBarTemplate@2x.png"))
    }
}
