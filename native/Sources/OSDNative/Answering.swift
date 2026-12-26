import AppKit
import ApplicationServices

/// Whether an app answers at all. One that hangs (the rainbow wheel) made every step wait for many seconds: Chess once held a task up for
/// a minute. It gets two chances; from then on each step says at once that it does not answer, until it does again.
enum Answering {
    private static let patience: Float = 0.6, lasts = 30.0, settling = 12.0
    private static let lock = NSLock()
    nonisolated(unsafe) private static var silent = [pid_t: (since: Date, times: Int)]()

    /// Every question to an app waits this long at most, unless a place in the code gives it more: macOS waits six seconds.
    static func setUp() { AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 1.5) }

    static func answers(_ pid: pid_t) -> Bool {
        let ax = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(ax, patience)
        var any: CFTypeRef?
        return AXUIElementCopyAttributeValue(ax, kAXRoleAttribute as CFString, &any) != .cannotComplete
    }

    /// Throws when this app has not answered for the second time. An app that has only just opened may take its time.
    static func check(_ app: ResolvedApp) throws {
        if answers(app.pid) { lock.withLock { _ = silent.removeValue(forKey: app.pid) }; return }
        if let born = app.runningApp.launchDate, Date().timeIntervalSince(born) < settling { return }
        let times = lock.withLock { () -> Int in
            let was = silent[app.pid], fresh = was.map { Date().timeIntervalSince($0.since) < lasts } ?? false
            let n = fresh ? was!.times + 1 : 1
            silent[app.pid] = (Date(), n)
            return n
        }
        if times > 1 { throw NativeError.failed("\(app.name) does not answer: it is busy or hangs. Leave it, go on with the rest, and tell the user") }
    }
}
