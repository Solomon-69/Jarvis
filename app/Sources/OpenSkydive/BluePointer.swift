// The pointer while the app moves it: the brand's rounded arrowhead in sky-blue glass, in the place of the Mac's own
// arrow. The arrow is hidden meanwhile and comes back when the task ends, or the moment the person moves the mouse.
import AppKit

@MainActor
final class BluePointer {
    /// The drawing's size in points; `tip` is where the point of the arrow sits in it, from the top left.
    static let size = NSSize(width: 34, height: 34)
    static let tip = CGPoint(x: 5, y: 5)
    private var panel: NSPanel?
    private(set) var shown = false

    /// Puts the tip on `p` (top-left global screen points).
    func show(at p: CGPoint) {
        let panel = panel ?? make()
        let top = NSScreen.screens.first?.frame.height ?? 0
        panel.setFrameOrigin(NSPoint(x: p.x - Self.tip.x, y: top - p.y + Self.tip.y - Self.size.height))
        guard !shown else { return }
        shown = true
        panel.orderFrontRegardless()
        SystemArrow.hide()
    }

    func hide() {
        guard shown else { return }
        shown = false
        SystemArrow.show()
        panel?.orderOut(nil)
    }

    private func make() -> NSPanel {
        let p = NSPanel(contentRect: NSRect(origin: .zero, size: Self.size), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.cursorWindow)))
        p.backgroundColor = .clear
        p.isOpaque = false
        p.hasShadow = false
        p.hidesOnDeactivate = false
        p.ignoresMouseEvents = true
        p.isReleasedWhenClosed = false
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        let view = NSImageView(frame: NSRect(origin: .zero, size: Self.size))
        view.image = BrandMark.pointerImage(size: Self.size, tip: Self.tip)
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

    static func hide() { if allowed { CGDisplayHideCursor(CGMainDisplayID()) } }
    static func show() { if allowed { CGDisplayShowCursor(CGMainDisplayID()) } }
}
