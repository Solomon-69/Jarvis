// The pointer while the app moves it: the Mac's own pointer, turned into the brand's drop of sky. Nothing is drawn on top and nothing
// follows it, so it costs no time: macOS shows another picture for the same pointer, in under a millisecond, and the person's own is back
// the same way. It needs no permission. The arrow of every app is blue meanwhile (PointerSkin), or an app under the pointer would put its
// own back for a moment; where another kind of pointer is up (a text bar), this app sets the blue one itself.
import AppKit

@MainActor
final class BluePointer {
    /// The drawing's size in points; `tip` is where the point of the arrow sits in it, from the top left.
    static let size = NSSize(width: 36, height: 36)
    static let tip = CGPoint(x: 5, y: 5)
    private static let cursor = NSCursor(image: BrandMark.pointerImage(size: size, tip: tip), hotSpot: tip)
    /// The same picture at the scales a screen may ask for.
    private static let images: [CGImage] = [1, 2, 4].compactMap { k in
        let w = Int(size.width * k), h = Int(size.height * k)
        guard let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        NSGraphicsContext.saveGraphicsState()
        defer { NSGraphicsContext.restoreGraphicsState() }
        NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
        BrandMark.pointerImage(size: size, tip: tip).draw(in: NSRect(x: 0, y: 0, width: w, height: h))
        return c.makeImage()
    }
    private(set) var shown = false
    private var checked: CFTimeInterval = 0

    /// Blue from now on. Called at every movement: the app under the pointer may have set its own meanwhile.
    func show() {
        guard Self.allowed else { return }
        if !shown { _ = PointerSkin.wear(Self.images, size: Self.size, hot: Self.tip) }
        shown = true
        Self.cursor.set()
    }

    /// Blue again when an app has put its own pointer there; looked at ten times a second at most.
    func keep() {
        let now = CACurrentMediaTime()
        guard shown, now - checked > 0.1 else { return }
        checked = now
        if NSCursor.currentSystem?.image.size != Self.size { Self.cursor.set() }
    }

    /// The person's own pointer, at once.
    func hide() {
        guard shown else { return }
        shown = false
        PointerSkin.takeOff()
        NSCursor.arrow.set()
    }

    private typealias Connection = @convention(c) () -> Int32
    private typealias SetProperty = @convention(c) (Int32, Int32, CFString, CFTypeRef) -> Int32
    /// An app that is not in front may set the pointer only after telling the window server so. Where that is refused, the pointer stays as it is.
    private static let allowed: Bool = {
        guard let lib = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY),
              let c = dlsym(lib, "SLSMainConnectionID"), let s = dlsym(lib, "SLSSetConnectionProperty") else { return false }
        let id = unsafeBitCast(c, to: Connection.self)()
        return unsafeBitCast(s, to: SetProperty.self)(id, id, "SetsCursorInBackground" as CFString, kCFBooleanTrue) == 0
    }()
}
