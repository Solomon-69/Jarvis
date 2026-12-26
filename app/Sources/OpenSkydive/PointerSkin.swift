// The pictures of the Mac's own pointers, in every app at once. macOS keeps the pointers all apps share under names (arrow, text bar, hand,
// resizing …); giving them another picture changes the pointer everywhere, with no permission. macOS does not undo it when the app ends, so
// the person's own are written down when the app starts, a mark is left while others are worn, and they are put back when the app quits and,
// after a crash, when it starts. (Mousecape and MaCursor showed these calls of the window server; none of their code is used.)
import AppKit

@MainActor
enum PointerSkin {
    private struct Arrow { let size: CGSize, hot: CGPoint, frames: UInt, duration: CGFloat, images: [CGImage] }
    private typealias Connection = @convention(c) () -> Int32
    private typealias Register = @convention(c) (Int32, UnsafePointer<CChar>, Bool, Bool, CGSize, CGPoint, UInt, CGFloat, CFArray, UnsafeMutablePointer<Int32>) -> Int32
    private typealias Copy = @convention(c) (Int32, UnsafePointer<CChar>, UnsafeMutablePointer<CGSize>, UnsafeMutablePointer<CGPoint>, UnsafeMutablePointer<UInt>, UnsafeMutablePointer<CGFloat>, UnsafeMutablePointer<Unmanaged<CFArray>?>) -> Int32
    private typealias Shape = @convention(c) (Int32, Int32, UnsafeMutablePointer<Unmanaged<CFArray>?>, UnsafeMutablePointer<CGSize>, UnsafeMutablePointer<CGPoint>, UnsafeMutablePointer<UInt>, UnsafeMutablePointer<CGFloat>) -> Int32
    private typealias Select = @convention(c) (Int32, Int32) -> Int32

    /// The hidden pointer ("Empty") is left alone: an app that hides the pointer still can.
    private static let names = ["Arrow", "ArrowS", "ArrowCtx", "IBeam", "IBeamS", "IBeamXOR", "Alias", "Copy", "Move", "Wait"].map { "com.apple.coregraphics." + $0 }
        + (0...60).map { "com.apple.cursor.\($0)" }
    private static func call<T>(_ name: String, _: T.Type) -> T? { dlsym(UnsafeMutableRawPointer(bitPattern: -2), name).map { unsafeBitCast($0, to: T.self) } }
    private static let register = call("CGSRegisterCursorWithImages", Register.self), copy = call("CGSCopyRegisteredCursorImages", Copy.self), select = call("CoreCursorSet", Select.self), shape = call("CoreCursorCopyImages", Shape.self)
    private static let count = call("CGSCurrentCursorSeed", Connection.self)
    private static let me = call("CGSMainConnectionID", Connection.self)?() ?? 0
    /// The person's own pointers by name, as last written down.
    private static var own: [String: Arrow] = [:]
    private static var worn = false

    /// How often the pointer on the screen has changed; cheap enough for every frame.
    static var changes: Int32 { count?() ?? 0 }

    /// At the start of the app: puts right what a crash left, and writes the person's own pointers down, so that turning blue takes no time.
    static func prepare() {
        if FileManager.default.fileExists(atPath: mark.path) {
            own = load() ?? [:]
            worn = !own.isEmpty
            takeOff()
            BluePointer.arrow()
        }
        BluePointer.clearLeft()
        note()
    }

    /// The app is gone and another process puts the pointer right (PointerGuard).
    static func rescue() {
        guard FileManager.default.fileExists(atPath: mark.path), let was = load(), !was.isEmpty else { return BluePointer.clearLeft() }
        own = was; worn = true
        takeOff()
        BluePointer.arrow()
    }

    /// Every pointer becomes `images` (one per scale). Nothing changes when macOS does not offer it.
    static func wear(_ images: [CGImage], size: CGSize, hot: CGPoint) {
        // Another size in System Settings since the start: write them down again. Never while ours are worn.
        if !worn, let now = read(names[0]), let was = own[names[0]], now.size != was.size || now.hot != was.hot { note() }
        guard !own.isEmpty, FileManager.default.createFile(atPath: mark.path, contents: nil) else { return }
        worn = true
        let ours = Arrow(size: size, hot: hot, frames: 1, duration: 0, images: images)
        for n in own.keys { put(n, ours) }
        _ = select?(me, 0)
    }

    /// The person's own pointers again, everywhere.
    static func takeOff() {
        guard worn else { return }
        for (n, a) in own { put(n, a) }
        worn = false
        _ = select?(me, 0)
        try? FileManager.default.removeItem(at: mark)
    }

    private static func note() {
        let now = names.reduce(into: [String: Arrow]()) { $0[$1] = read($1) }
        // Never take our own picture for the person's.
        guard let arrow = now[names[0]], arrow.size != BluePointer.size, save(now) else { return }
        own = now
    }

    private static func read(_ name: String) -> Arrow? {
        var size = CGSize.zero, hot = CGPoint.zero, frames: UInt = 0, duration: CGFloat = 0, got: Unmanaged<CFArray>?
        var found = copy.map { $0(me, name, &size, &hot, &frames, &duration, &got) == 0 } ?? false
        // A shape no app has used yet is not kept under its name; the first app to use it would put the plain one there.
        if !found, let shape, let n = Int32(name.dropFirst("com.apple.cursor.".count)), name.hasPrefix("com.apple.cursor.") { found = shape(me, n, &got, &size, &hot, &frames, &duration) == 0 }
        guard found, let list = got?.takeRetainedValue() as? [CGImage], !list.isEmpty else { return nil }
        return Arrow(size: size, hot: hot, frames: frames, duration: duration, images: list)
    }

    private static func put(_ name: String, _ a: Arrow) {
        var seed: Int32 = 0
        _ = register?(me, name, true, true, a.size, a.hot, a.frames, a.duration, a.images as CFArray, &seed)
    }

    // MARK: On the disk

    private struct Kept: Codable { let name: String, w, h, x, y: Double, frames: UInt, duration: Double, pngs: [Data] }
    private static let file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".local/state/jarvis/own-pointer.json")
    /// There while other pictures are worn.
    private static let mark = file.deletingLastPathComponent().appendingPathComponent("pointer-worn")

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
