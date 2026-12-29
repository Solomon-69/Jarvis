// The agent's own pointer beside the person's: a drop of the brand's sky (of orange with Claude) on a glass pane over the screen, which lets every click through.
// The person's mouse is never moved. Clicks go to the app itself and wait for nothing drawn here; this only shows where they land.
// On its way it stretches along the line and grows thin, and where it arrives it squashes a little and settles (PointerStretch).
import AppKit

@MainActor
final class SecondPointer: NSObject {
    private var panel: NSPanel?
    private let drop = CALayer()
    private var link: CADisplayLink?
    private var path = PointerPath(from: .zero, to: .zero), start: CFTimeInterval = 0
    private var at: CGPoint?
    private var working = false
    private var stretch = PointerStretch()
    private static let scale: CGFloat = 1.15
    /// Its own colours, for a part that runs beside another (SecondPointers); nil: those of the app now.
    private let paint: BrandPalette.Mark?
    /// Where it is, while it can be seen.
    var spot: CGPoint? { at }

    init(paint: BrandPalette.Mark? = nil) { self.paint = paint; super.init() }

    private var calm: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

    func work(_ on: Bool) {
        guard RealPointer.wanted, !QuietHarness.on, on != working else { return }
        working = on
        if !on { fade(out: true) } // it comes into sight with the first thing it does
    }

    func recolour() {
        let size = BluePointer.size, paint = paint ?? (BrandTheme.shared.isClaude ? BrandPalette.orangeMark : BrandPalette.blueMark)
        CATransaction.begin(); CATransaction.setDisableActions(true)
        drop.contents = BrandMark.pointerImage(size: CGSize(width: size.width * 2, height: size.height * 2), tip: CGPoint(x: BluePointer.tip.x * 2, y: BluePointer.tip.y * 2), paint: paint)
        CATransaction.commit()
    }

    /// `point` in top-left global screen points, as the service reports it; `from`: where it comes from when it was not to be seen.
    func glide(to point: CGPoint, speed: Double = 1, from start0: CGPoint? = nil) {
        guard working, let screen = Self.screen(of: point) else { return }
        let from = at ?? start0 ?? CGEvent(source: nil)?.location ?? point
        lay(on: screen)
        if at == nil { fade(out: false) }
        path = PointerPath(from: from, to: point, speed: speed)
        start = CACurrentMediaTime()
        if calm || hypot(point.x - from.x, point.y - from.y) < 3 { link?.invalidate(); link = nil; stretch = PointerStretch(); return draw(point) }
        stretch.begin(from: from, to: point, length: path.length)
        guard link == nil else { return }
        let l = screen.displayLink(target: self, selector: #selector(frame(_:)))
        l.add(to: .main, forMode: .common)
        link = l
    }

    @objc private func frame(_ l: CADisplayLink) {
        let gone = CACurrentMediaTime() - start
        stretch.move(gone)
        draw(path.point(after: gone))
        if gone > path.length, stretch.isStill(gone) { stretch.amount = 0; draw(path.to); l.invalidate(); link = nil }
    }

    private func draw(_ p: CGPoint) {
        at = p
        guard let panel, let top = NSScreen.screens.first?.frame.maxY else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        drop.position = CGPoint(x: p.x - panel.frame.minX, y: top - p.y - panel.frame.minY)
        drop.setAffineTransform(stretch.transform.scaledBy(x: Self.scale, y: Self.scale))
        CATransaction.commit()
    }

    private func fade(out: Bool) {
        drop.opacity = out ? 0 : 1 // Core Animation's own quarter second
        guard out else { return }
        at = nil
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
            v.layer?.addSublayer(drop)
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
