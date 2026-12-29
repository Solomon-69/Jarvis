import Foundation

/// Stop, at once and in the middle of a step. "halt" notes the moment and lets go of every key; each request that began before it ends at its
/// next check: between two keys, two moves of a drag, two ticks of a scroll. A request that comes after it runs as always.
enum Halt {
    /// When the request at work began. Work outside a request (no value) is never halted.
    @TaskLocal static var began = UInt64.max
    private static let lock = NSLock()
    nonisolated(unsafe) private static var at: UInt64 = 0

    static var now: UInt64 { DispatchTime.now().uptimeNanoseconds }
    static var fired: Bool { lock.withLock { at > began } }

    static func fire() -> Int {
        lock.withLock { at = now }
        return HeldKeys.shared.releaseAll()
    }

    static func check() throws { if fired { throw NativeError.failed("stopped by the user") } }

    /// A pause that Stop ends. True when it was cut short.
    @discardableResult static func rest(_ us: useconds_t) -> Bool {
        var left = us
        while left > 0 {
            if fired { return true }
            let part = min(left, 5_000)
            usleep(part)
            left -= part
        }
        return fired
    }
}
