// The pointer while the app moves it: the Mac's own pointer, turned into the brand's drop of sky. Nothing is drawn on top and nothing
// follows it, so it costs no time: macOS shows another picture for the same pointer, in under a millisecond, and the person's own is back
// the same way. It needs no permission. Every pointer macOS keeps (arrow, text bar, hand, resizing) is blue meanwhile (PointerSkin), or an app
// under the pointer would put its own back for a moment; where an app shows a pointer of its own drawing, this app sets the blue one again.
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
    private var shown = false
    /// macOS's count of pointer changes when ours was last seen there.
    private var seen: Int32 = -1

    /// Blue from now on, whatever is under the pointer.
    func show() {
        guard Self.allowed, !shown else { return }
        PointerSkin.wear(Self.images, size: Self.size, hot: Self.tip)
        shown = true
        Self.cursor.set()
        seen = PointerSkin.changes
    }

    /// Blue again when an app has put a pointer of its own drawing there. Reading the count takes 2 millionths of a second, so this
    /// may run at every frame; the picture itself is looked at only when the count has moved.
    func keep() {
        guard shown, PointerSkin.changes != seen else { return }
        if NSCursor.currentSystem?.image.size != Self.size { Self.cursor.set() }
        seen = PointerSkin.changes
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
