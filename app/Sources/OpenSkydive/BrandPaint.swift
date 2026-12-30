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
}
