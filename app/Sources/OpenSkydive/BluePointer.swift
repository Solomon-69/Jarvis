// The pointer while the app moves it: the brand's rounded arrowhead as a drop of sky, in the place of the Mac's own arrow. When it
// clicks it dips and a thin ring of sky opens from its tip. The arrow is hidden meanwhile and comes back when the task ends, or
// the moment the person moves the mouse.
import AppKit

@MainActor
final class BluePointer {
    /// The drawing's size in points; `tip` is where the point of the arrow sits in it, from the top left.
    static let size = NSSize(width: 36, height: 36)
    static let tip = CGPoint(x: 5, y: 5)
    /// Room round the arrow for the ring of a click.
    private static let room: CGFloat = 26
    private var panel: NSPanel?
    private let arrow = CALayer(), ring = CAShapeLayer()
    private(set) var shown = false

    /// Puts the tip on `p` (top-left global screen points).
    func show(at p: CGPoint) {
        let panel = panel ?? make()
        let top = NSScreen.screens.first?.frame.height ?? 0
        panel.setFrameOrigin(NSPoint(x: p.x - Self.tip.x - Self.room, y: top - p.y + Self.tip.y - Self.size.height - Self.room))
        SystemArrow.hide() // every time: an app may have brought the arrow back
        guard !shown else { return }
        shown = true
        leaving += 1
        panel.orderFrontRegardless()
        change(from: 0.55, to: 1, shown: true)
    }

    /// The Mac's own arrow is back at once, so the person's hand is never without one; the blue one melts into it where it is.
    func hide() {
        guard shown else { return }
        shown = false
        SystemArrow.show()
        leaving += 1
        let turn = leaving
        change(from: 1, to: 0.55, shown: false)
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.melt) { [weak self] in
            guard let self, self.leaving == turn else { return }
            self.panel?.orderOut(nil)
        }
    }

    private static let melt: TimeInterval = 0.16
    private var leaving = 0

    /// Grows out of the arrow's tip, or shrinks back into it.
    private func change(from: CGFloat, to: CGFloat, shown: Bool) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        arrow.transform = CATransform3DIdentity
        arrow.opacity = shown ? 1 : 0
        CATransaction.commit()
        let size = CABasicAnimation(keyPath: "transform.scale"), fade = CABasicAnimation(keyPath: "opacity"), both = CAAnimationGroup()
        size.fromValue = from; size.toValue = to
        fade.fromValue = shown ? 0.2 : 1; fade.toValue = shown ? 1 : 0
        both.animations = [size, fade]
        both.duration = shown ? 0.14 : Self.melt
        both.timingFunction = CAMediaTimingFunction(name: .easeOut)
        arrow.add(both, forKey: "change")
    }

    /// The click, where the tip is.
    func press() {
        guard shown else { return }
        let dip = CAKeyframeAnimation(keyPath: "transform.scale")
        dip.values = [1, 0.82, 1.04, 1]
        dip.keyTimes = [0, 0.3, 0.7, 1]
        dip.duration = 0.32
        dip.timingFunctions = Array(repeating: CAMediaTimingFunction(name: .easeInEaseOut), count: 3)
        arrow.add(dip, forKey: "press")
        let grow = CABasicAnimation(keyPath: "transform.scale"), fade = CABasicAnimation(keyPath: "opacity"), both = CAAnimationGroup()
        grow.fromValue = 0.25; grow.toValue = 1
        fade.fromValue = 0.85; fade.toValue = 0
        both.animations = [grow, fade]
        both.duration = 0.42
        both.timingFunction = CAMediaTimingFunction(name: .easeOut)
        ring.add(both, forKey: "press")
    }

    private func make() -> NSPanel {
        let full = NSSize(width: Self.size.width + 2 * Self.room, height: Self.size.height + 2 * Self.room)
        let p = NSPanel(contentRect: NSRect(origin: .zero, size: full), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.cursorWindow)))
        p.backgroundColor = .clear
        p.isOpaque = false
        p.hasShadow = false
        p.hidesOnDeactivate = false
        p.ignoresMouseEvents = true
        p.isReleasedWhenClosed = false
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        let view = NSView(frame: NSRect(origin: .zero, size: full)), at = CGPoint(x: Self.room + Self.tip.x, y: full.height - Self.room - Self.tip.y)
        let layer = CALayer()
        view.layer = layer
        view.wantsLayer = true
        let r: CGFloat = 22
        ring.path = CGPath(ellipseIn: CGRect(x: -r, y: -r, width: 2 * r, height: 2 * r), transform: nil)
        ring.fillColor = nil
        ring.strokeColor = BrandMark.rgb(BrandPalette.sky)
        ring.lineWidth = 2.5
        ring.position = at
        ring.opacity = 0
        // The arrow shrinks towards its tip, so the tip stays on the target.
        arrow.anchorPoint = CGPoint(x: Self.tip.x / Self.size.width, y: 1 - Self.tip.y / Self.size.height)
        arrow.bounds = CGRect(origin: .zero, size: Self.size)
        arrow.position = at
        arrow.contentsScale = 3
        arrow.contents = BrandMark.pointerImage(size: Self.size, tip: Self.tip).layerContents(forContentsScale: 3)
        layer.addSublayer(ring)
        layer.addSublayer(arrow)
        p.contentView = view
        panel = p
        return p
    }
}

/// The Mac's own arrow. An app in the background may hide it only after telling the window server so; if the app ends,
/// the window server brings the arrow back by itself.
@MainActor
private enum SystemArrow {
    private typealias Connection = @convention(c) () -> Int32
    private typealias SetProperty = @convention(c) (Int32, Int32, CFString, CFTypeRef) -> Int32
    private static let allowed: Bool = {
        guard let lib = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY),
              let c = dlsym(lib, "SLSMainConnectionID"), let s = dlsym(lib, "SLSSetConnectionProperty") else { return false }
        let id = unsafeBitCast(c, to: Connection.self)()
        return unsafeBitCast(s, to: SetProperty.self)(id, id, "SetsCursorInBackground" as CFString, kCFBooleanTrue) == 0
    }()

    /// Hiding is counted by the window server: as many shows as hides bring the arrow back.
    private static var hides = 0
    private typealias Visible = @convention(c) () -> Int32
    /// CGCursorIsVisible, which Swift does not offer any more.
    private static let visible: Visible? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "CGCursorIsVisible").map { unsafeBitCast($0, to: Visible.self) }

    static func hide() {
        guard allowed, hides == 0 || (hides < 40 && visible?() != 0 && visible != nil) else { return }
        CGDisplayHideCursor(CGMainDisplayID())
        hides += 1
    }
    static func show() {
        while hides > 0 { CGDisplayShowCursor(CGMainDisplayID()); hides -= 1 }
    }
}
