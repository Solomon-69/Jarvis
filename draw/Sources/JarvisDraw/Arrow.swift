// Jarvis's own pointer on the board: the same drop of sky as everywhere else (app/Sources/OpenSkydive/BrandPaint.swift, BrandRing.swift).
// It glides to where the strokes are, at every picture the screen shows, and never jumps.
import AppKit

final class Arrow: NSView {
    private static let side: CGFloat = 30, tip: CGFloat = 4.5
    /// The time in which it makes up most of the way to the stroke that is being drawn.
    private static let lag = 0.032
    private let drop = CALayer()
    private var link: CADisplayLink?, last = CACurrentMediaTime(), at = CGPoint.zero, seen = false
    /// Where the pointer draws now, from the top left corner of the board. Set from the main thread.
    var goal = CGPoint.zero

    override var isFlipped: Bool { true }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    init(frame: NSRect, colours: [UInt32]) {
        super.init(frame: frame)
        wantsLayer = true
        autoresizingMask = [.width, .height]
        drop.contents = Self.picture(colours)
        drop.contentsScale = 2
        drop.bounds = CGRect(x: 0, y: 0, width: Self.side, height: Self.side)
        drop.anchorPoint = CGPoint(x: Self.tip / Self.side, y: Self.tip / Self.side)
        drop.opacity = 0
        layer?.addSublayer(drop)
    }
    required init?(coder: NSCoder) { nil }

    func show() {
        guard link == nil else { return }
        if !seen { at = CGPoint(x: bounds.midX, y: bounds.maxY + 20) }
        seen = true
        link = displayLink(target: self, selector: #selector(step))
        link?.add(to: .main, forMode: .common)
        drop.opacity = 1
        last = CACurrentMediaTime()
    }

    func hide() {
        link?.invalidate()
        link = nil
        drop.opacity = 0 // fades by itself
    }

    @objc private func step() {
        let now = CACurrentMediaTime(), part = 1 - exp(-(now - last) / Self.lag)
        last = now
        at = CGPoint(x: at.x + (goal.x - at.x) * part, y: at.y + (goal.y - at.y) * part)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        drop.position = at
        CATransaction.commit()
    }

    /// `colours`: tip, middle, body, tail, shadow.
    private static func picture(_ c: [UInt32]) -> NSImage {
        func rgb(_ h: UInt32, _ a: CGFloat = 1) -> CGColor { CGColor(srgbRed: CGFloat(h >> 16 & 255) / 255, green: CGFloat(h >> 8 & 255) / 255, blue: CGFloat(h & 255) / 255, alpha: a) }
        let p = CGMutablePath()
        p.move(to: CGPoint(x: -78, y: -78))
        p.addLine(to: CGPoint(x: 88, y: -22))
        p.addArc(tangent1End: CGPoint(x: 4, y: 4), tangent2End: CGPoint(x: -22, y: 88), radius: 70)
        p.addLine(to: CGPoint(x: -22, y: 88))
        p.closeSubpath()
        let shape = p.union(p.copy(strokingWithWidth: 62, lineCap: .round, lineJoin: .round, miterLimit: 10)), box = shape.boundingBoxOfPath
        return NSImage(size: NSSize(width: side, height: side), flipped: false) { r in
            guard let x = NSGraphicsContext.current?.cgContext else { return false }
            let k = (r.width - 2 * tip) / box.width, from = CGPoint(x: box.minX, y: box.minY), to = CGPoint(x: box.maxX * 0.8, y: box.maxY * 0.8), space = CGColorSpace(name: CGColorSpace.sRGB)!
            x.translateBy(x: tip, y: r.height - tip)
            x.scaleBy(x: k, y: -k)
            x.translateBy(x: -box.minX, y: -box.minY)
            x.saveGState()
            x.setShadow(offset: CGSize(width: 0, height: -tip * 0.4), blur: tip, color: rgb(c[4], 0.5))
            x.addPath(shape)
            x.setFillColor(rgb(c[2]))
            x.fillPath()
            x.restoreGState()
            x.addPath(shape)
            x.clip()
            x.drawLinearGradient(CGGradient(colorsSpace: space, colors: [rgb(c[0]), rgb(c[1]), rgb(c[3])] as CFArray, locations: [0, 0.45, 1])!, start: from, end: to, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
            // A thin pale edge: the picture under it may be as blue as the arrow.
            x.addPath(shape)
            x.setStrokeColor(rgb(0xffffff, 0.85))
            x.setLineWidth(16)
            x.strokePath()
            return true
        }
    }
}
