// Brand drawing: the app icon, the menu bar image and the tiles the app shows of
// itself, all from the one mark in BrandPaint.swift. app/build.sh writes them into the bundle with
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

    /// The mark on its own layer, apart from the tile under it.
    private static func layer(_ ctx: CGContext, _ draw: () -> Void) {
        ctx.beginTransparencyLayer(auxiliaryInfo: nil)
        draw()
        ctx.endTransparencyLayer()
    }

    /// The icon: a tile on the 824/1024 grid with a soft bevel inside its edge. `tileOnly`: the tile fills the image,
    /// for the app's own surfaces (Settings sidebar, What's New).
    static func appIcon(size: CGFloat, light: Bool = false, tileOnly: Bool = false) -> NSImage {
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
            // The app's own surfaces show the same flow of sky as the icon in the Dock.
            if let sky = OrbShader.shared?.still(OrbLook(phase: 27, tile: 1), px: Int(size)) { ctx.draw(sky, in: tileRect) }
            layer(ctx) {
                let k = 0.52 * tileRect.width / orbArrow.boundingBoxOfPath.width
                ctx.translateBy(x: r.midX + 8 * k, y: r.midY - 8 * k)
                ctx.scaleBy(x: k, y: -k)
                ctx.setShadow(offset: CGSize(width: 0, height: -10 * u), blur: 26 * u, color: rgb(0x03143c, 0.3))
                ctx.addPath(orbArrow)
                ctx.setFillColor(.white)
                ctx.fillPath()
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
                enterMark(ctx, center: CGPoint(x: r.midX, y: r.midY), scale: 0.5 * 17 / R)
                ctx.setFillColor(.black)
                ctx.addPath(ring(notch: 0.055))
                ctx.fillPath()
                ctx.scaleBy(x: 1.18, y: 1.18) // larger than in the icon, so it reads at 18 points
                ctx.addPath(pointer)
                ctx.fillPath()
            }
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
            try write(appIcon(size: 512, light: light, tileOnly: true), pixels: 512, to: dir.appendingPathComponent("AppTile-\(name).png"))
        }
        try write(drawnMenuBarImage(), pixels: 18, to: dir.appendingPathComponent("MenuBarTemplate.png"))
        try write(drawnMenuBarImage(), pixels: 36, to: dir.appendingPathComponent("MenuBarTemplate@2x.png"))
    }
}
