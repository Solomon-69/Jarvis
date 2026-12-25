// The picture of the Mac's own arrow, in every app at once. macOS keeps the arrow of all apps under two names; giving both another picture
// changes the pointer everywhere in under a millisecond, with no permission. macOS does not undo it when the app ends, so the person's own
// arrow is written down before the first change, and put back when the app quits and, after a crash, when it starts.
// (Mousecape and MaCursor showed these calls of the window server; none of their code is used.)
import AppKit

@MainActor
enum PointerSkin {
    private struct Arrow { let size: CGSize, hot: CGPoint, frames: UInt, duration: CGFloat, images: [CGImage] }
    private typealias Connection = @convention(c) () -> Int32
    private typealias Register = @convention(c) (Int32, UnsafePointer<CChar>, Bool, Bool, CGSize, CGPoint, UInt, CGFloat, CFArray, UnsafeMutablePointer<Int32>) -> Int32
    private typealias Copy = @convention(c) (Int32, UnsafePointer<CChar>, UnsafeMutablePointer<CGSize>, UnsafeMutablePointer<CGPoint>, UnsafeMutablePointer<UInt>, UnsafeMutablePointer<CGFloat>, UnsafeMutablePointer<Unmanaged<CFArray>?>) -> Int32
    private typealias Select = @convention(c) (Int32, Int32) -> Int32

    private static let names = ["com.apple.coregraphics.Arrow", "com.apple.coregraphics.ArrowS"]
    private static func call<T>(_ name: String, _: T.Type) -> T? { dlsym(UnsafeMutableRawPointer(bitPattern: -2), name).map { unsafeBitCast($0, to: T.self) } }
    private static let register = call("CGSRegisterCursorWithImages", Register.self), copy = call("CGSCopyRegisteredCursorImages", Copy.self), select = call("CoreCursorSet", Select.self)
    private static let me = call("CGSMainConnectionID", Connection.self)?() ?? 0
    /// The person's own arrow by name, while another picture is in its place.
    private static var own: [String: Arrow] = [:]
    static var on: Bool { !own.isEmpty }

    /// Every arrow becomes `images` (one per scale). False when macOS does not offer it: then nothing has changed.
    static func wear(_ images: [CGImage], size: CGSize, hot: CGPoint) -> Bool {
        guard own.isEmpty else { return true }
        var mine: [String: Arrow] = [:]
        for n in names { if let a = read(n) { guard a.size != size else { return false }; mine[n] = a } } // never take our own picture for the person's
        guard !mine.isEmpty, save(mine) else { return false }
        own = mine
        for n in mine.keys { _ = put(n, Arrow(size: size, hot: hot, frames: 1, duration: 0, images: images)) }
        _ = select?(me, 0)
        return true
    }

    /// The person's own arrow again, everywhere.
    static func takeOff() {
        guard !own.isEmpty else { return }
        for (n, a) in own { _ = put(n, a) }
        own = [:]
        _ = select?(me, 0)
        try? FileManager.default.removeItem(at: file)
    }

    /// After a crash: the file is only there while another picture is worn.
    static func mend() {
        guard own.isEmpty, let kept = load() else { return }
        own = kept
        takeOff()
    }

    private static func read(_ name: String) -> Arrow? {
        var size = CGSize.zero, hot = CGPoint.zero, frames: UInt = 0, duration: CGFloat = 0, got: Unmanaged<CFArray>?
        guard let copy, copy(me, name, &size, &hot, &frames, &duration, &got) == 0, let list = got?.takeRetainedValue() as? [CGImage], !list.isEmpty else { return nil }
        return Arrow(size: size, hot: hot, frames: frames, duration: duration, images: list)
    }

    private static func put(_ name: String, _ a: Arrow) -> Bool {
        var seed: Int32 = 0
        return register?(me, name, true, true, a.size, a.hot, a.frames, a.duration, a.images as CFArray, &seed) == 0
    }

    // MARK: On the disk

    private struct Kept: Codable { let name: String, w, h, x, y: Double, frames: UInt, duration: Double, pngs: [Data] }
    private static let file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".local/state/jarvis/own-pointer.json")

    private static func save(_ all: [String: Arrow]) -> Bool {
        let kept = all.map { n, a in
            Kept(name: n, w: a.size.width, h: a.size.height, x: a.hot.x, y: a.hot.y, frames: a.frames, duration: a.duration,
                 pngs: a.images.compactMap { NSBitmapImageRep(cgImage: $0).representation(using: .png, properties: [:]) })
        }
        guard kept.allSatisfy({ !$0.pngs.isEmpty }), let data = try? JSONEncoder().encode(kept) else { return false }
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        return (try? data.write(to: file, options: .atomic)) != nil
    }

    private static func load() -> [String: Arrow]? {
        guard let data = try? Data(contentsOf: file), let kept = try? JSONDecoder().decode([Kept].self, from: data), !kept.isEmpty else { return nil }
        return kept.reduce(into: [:]) { all, k in
            all[k.name] = Arrow(size: CGSize(width: k.w, height: k.h), hot: CGPoint(x: k.x, y: k.y), frames: k.frames, duration: k.duration,
                                images: k.pngs.compactMap { NSBitmapImageRep(data: $0)?.cgImage })
        }
    }
}
