import Foundation

/// Night Shift and True Tone, switched where Control Centre switches them, without opening it (1.2 to 1.4 s before, 30 Dec 2026). macOS has no public call
/// for either: when a class or a method is missing on a future macOS this says so, and the caller goes through Control Centre.
enum ScreenColour {
    private static func client(_ name: String) throws -> NSObject {
        Bundle(path: "/System/Library/PrivateFrameworks/CoreBrightness.framework")?.load()
        guard let kind = NSClassFromString(name) as? NSObject.Type else { throw NativeError.failed("not on this macOS") }
        return kind.init()
    }
    private static func bool(_ o: NSObject, _ name: String) -> Bool? {
        let s = NSSelectorFromString(name)
        guard o.responds(to: s), let m = class_getInstanceMethod(type(of: o), s) else { return nil }
        return unsafeBitCast(method_getImplementation(m), to: (@convention(c) (NSObject, Selector) -> Bool).self)(o, s)
    }
    private static func set(_ o: NSObject, _ on: Bool) throws {
        let s = NSSelectorFromString("setEnabled:")
        guard o.responds(to: s), let m = class_getInstanceMethod(type(of: o), s) else { throw NativeError.failed("not on this macOS") }
        _ = unsafeBitCast(method_getImplementation(m), to: (@convention(c) (NSObject, Selector, Bool) -> Bool).self)(o, s, on)
    }
    /// The first two bytes of its status: active, enabled.
    private static func warm(_ o: NSObject) -> Bool? {
        let s = NSSelectorFromString("getBlueLightStatus:")
        guard o.responds(to: s), let m = class_getInstanceMethod(type(of: o), s) else { return nil }
        let room = UnsafeMutableRawPointer.allocate(byteCount: 256, alignment: 8)
        defer { room.deallocate() }
        room.initializeMemory(as: UInt8.self, repeating: 0, count: 256)
        guard unsafeBitCast(method_getImplementation(m), to: (@convention(c) (NSObject, Selector, UnsafeMutableRawPointer) -> Bool).self)(o, s, room) else { return nil }
        return room.load(fromByteOffset: 1, as: UInt8.self) != 0
    }

    static func flip(_ what: String, want: Bool?) async throws -> [String: Any] {
        let night = what == "night shift", o = try client(night ? "CBBlueLightClient" : "CBTrueToneClient")
        func now() -> Bool? { night ? warm(o) : bool(o, "enabled") }
        guard let was = now() else { throw NativeError.failed("not on this macOS") }
        let to = want ?? !was
        if was != to { try set(o, to) }
        for _ in 0..<20 where now() != to { try await Task.sleep(nanoseconds: 20_000_000) }
        guard now() == to else { throw NativeError.failed("it did not change") }
        return ["on": to, "was": was]
    }
}
