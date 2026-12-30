// The agent's own pointer beside the person's: a drop of the brand's sky (of orange with Claude) on a glass pane over the screen, which lets every click through.
// The person's mouse is never moved. Clicks go to the app itself and wait for nothing drawn here; this only shows where they land.
// On a longer way it is a thin drop, arrives as a dot and grows out of it again (PointerDrop); on a short one it only stretches (PointerStretch).
import AppKit

@MainActor
final class SecondPointer: NSObject {
    private var panel: NSPanel?
    private let drop = CALayer()
    private var link: CADisplayLink?
    private var path = PointerPath(from: .zero, to: .zero), start: CFTimeInterval = 0
    private var at: CGPoint?
    private var working = false
    private var stretch = PointerStretch(), way = PointerDrop()
    private let dart = CAShapeLayer(), ring = CAShapeLayer()
    /// Clicks may come faster than the eye follows: the places it still has to visit, in their order. The clicks never wait for it.
    private var waiting: [CGPoint] = []
    private static let scale: CGFloat = 1.15, most = 8, hurry: TimeInterval = 0.04
    /// Its own colours, for a part that runs beside another (SecondPointers); nil: those of the app now.
    private let paint: BrandPalette.Mark?
    /// Where it is, while it can be seen.
    var spot: CGPoint? { at }

    init(paint: BrandPalette.Mark? = nil) { self.paint = paint; super.init() }

    private var calm: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

    func work(_ on: Bool) {
        guard RealPointer.wanted, !QuietHarness.on, on != working else { return }
        working = on
        if !on, link == nil { fade(out: true) } // still on its way: it arrives first (frame). It comes into sight with the first thing it does
    }

    func recolour() {
        let size = BluePointer.size, paint = paint ?? (BrandTheme.shared.isClaude ? BrandPalette.orangeMark : BrandPalette.blueMark)
        CATransaction.begin(); CATransaction.setDisableActions(true)
        drop.contents = BrandMark.pointerImage(size: CGSize(width: size.width * 2, height: size.height * 2), tip: CGPoint(x: BluePointer.tip.x * 2, y: BluePointer.tip.y * 2), paint: paint)
        dart.fillColor = CGColor(srgbRed: CGFloat(paint.azure >> 16 & 255) / 255, green: CGFloat(paint.azure >> 8 & 255) / 255, blue: CGFloat(paint.azure & 255) / 255, alpha: 1)
        CATransaction.commit()
    }

    /// `point` in top-left global screen points, as the service reports it; `from`: where it comes from when it was not to be seen.
    func glide(to point: CGPoint, speed: Double = 1, from start0: CGPoint? = nil) {
        guard working, let screen = Self.screen(of: point) else { return }
        if link != nil, !calm, CACurrentMediaTime() - start < path.length || !waiting.isEmpty { waiting = Array((waiting + [point]).suffix(Self.most)); return }
        let from = at ?? start0 ?? CGEvent(source: nil)?.location ?? point
        lay(on: screen)
        if at == nil { fade(out: false) }
        path = PointerPath(from: from, to: point, speed: speed)
        start = CACurrentMediaTime()
        if calm || hypot(point.x - from.x, point.y - from.y) < 3 { link?.invalidate(); link = nil; stretch = PointerStretch(); way = PointerDrop(); return draw(point) }
        stretch.begin(from: from, to: point, length: path.length)
        way.begin(path)
        guard link == nil else { return }
        let l = screen.displayLink(target: self, selector: #selector(frame(_:)))
        l.add(to: .main, forMode: .common)
        link = l
    }

    @objc private func frame(_ l: CADisplayLink) {
        var gone = CACurrentMediaTime() - start
        while gone > path.length, let next = waiting.first {
            waiting.removeFirst()
            start += path.length
            gone -= path.length
            let own = PointerPath(from: path.to, to: next)
            path = PointerPath(from: path.to, to: next, speed: max(1, own.length / Self.hurry))
            stretch.begin(from: path.from, to: next, length: path.length)
            way.begin(path)
        }
        stretch.move(gone)
        draw(way.head(gone), gone)
        if gone > path.length, stretch.isStill(gone), way.isStill(gone) { stretch.amount = 0; draw(path.to); l.invalidate(); link = nil; if !working { DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in if self?.working == false { self?.fade(out: true) } } } }
    }

    /// `gone`: seconds since it left; nil when it stands still.
    private func draw(_ p: CGPoint, _ gone: TimeInterval? = nil) {
        at = p
        guard let panel, let top = NSScreen.screens.first?.frame.maxY else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        func here(_ q: CGPoint) -> CGPoint { CGPoint(x: q.x - panel.frame.minX, y: top - q.y - panel.frame.minY) }
        let size = gone.map(way.arrow) ?? 1, line = gone.flatMap(way.outline), wave = gone.flatMap(way.ring)
        drop.position = here(p)
        drop.isHidden = size < 0.05
        drop.setAffineTransform((size < 1 ? .identity : stretch.transform).scaledBy(x: Self.scale * max(0.05, size), y: Self.scale * max(0.05, size)))
        dart.isHidden = line == nil
        if let line { dart.path = PointerDrop.shape(head: here(line.head), tail: here(line.tail)) }
        ring.isHidden = wave == nil
        if let wave { let c = here(path.to); ring.path = CGPath(ellipseIn: CGRect(x: c.x - wave.radius, y: c.y - wave.radius, width: 2 * wave.radius, height: 2 * wave.radius), transform: nil); ring.opacity = Float(wave.strength) }
        CATransaction.commit()
    }

    private func fade(out: Bool) {
        for l in [drop, dart, ring] as [CALayer] where out || l !== ring { l.opacity = out ? 0 : 1 } // Core Animation's own quarter second
        guard out else { return }
        at = nil
        waiting = []
        link?.invalidate()
        link = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in if self?.working == false { self?.panel?.orderOut(nil) } }
    }

    private func lay(on screen: NSScreen) {
        if panel == nil {
            let p = NSPanel(contentRect: screen.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            p.isOpaque = false; p.backgroundColor = .clear; p.hasShadow = false; p.ignoresMouseEvents = true; p.hidesOnDeactivate = false
            p.level = NSWindow.Level(Int(CGWindowLevelForKey(.cursorWindow)) - 1)
            p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
            p.setAccessibilityElement(false)
            let v = NSView(); v.wantsLayer = true; v.setAccessibilityElement(false)
            p.contentView = v
            let size = BluePointer.size, tip = BluePointer.tip
            drop.bounds = CGRect(origin: .zero, size: size)
            drop.anchorPoint = CGPoint(x: tip.x / size.width, y: 1 - tip.y / size.height)
            drop.contentsGravity = .resizeAspect
            drop.opacity = 0
            dart.strokeColor = NSColor.white.withAlphaComponent(0.9).cgColor; dart.lineWidth = 1; dart.lineJoin = .round; dart.isHidden = true; dart.opacity = 0
            ring.fillColor = nil; ring.strokeColor = NSColor.white.cgColor; ring.lineWidth = 1.5; ring.isHidden = true
            for l in [ring, dart, drop] as [CALayer] { v.layer?.addSublayer(l) }
            panel = p
            recolour()
        }
        if panel?.frame != screen.frame { panel?.setFrame(screen.frame, display: false) }
        panel?.orderFrontRegardless()
    }

    private static func screen(of p: CGPoint) -> NSScreen? {
        guard let top = NSScreen.screens.first?.frame.maxY else { return nil }
        return NSScreen.screens.first { NSMouseInRect(CGPoint(x: p.x, y: top - p.y), $0.frame, false) } ?? NSScreen.main
    }
}
