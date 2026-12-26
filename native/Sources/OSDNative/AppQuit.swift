import AppKit
import Foundation

/// Quits an app the way its Quit menu command or the Dock's Quit does (`NSRunningApplication.terminate`,
/// a quit Apple Event), so every window and tab closes, in the background and with no prompt for
/// permission. A synthesized cmd+q does not do this for a background app: Chromium browsers want the
/// keys held ("Hold ⌘Q to quit") and cmd+w needs a key window, which a background app lacks.
/// Never launches the app and never force-quits: an app that asks first (unsaved changes, "close all
/// tabs?") stays running with its dialog, and the answer says so.
enum AppQuit {
    /// Processes the user's session needs, and Jarvis itself.
    private static let refused: Set<String> = [
        "com.apple.finder", "com.apple.dock", "com.apple.loginwindow", "com.apple.systemuiserver",
        "com.apple.controlcenter", "com.apple.notificationcenterui", "com.apple.windowmanager",
    ]

    /// `state`: "quit" (it exited), "not-running" (nothing to quit), "running" (still up after
    /// `timeoutMs`: it is most likely showing a dialog) "hangs" (still up and answering nothing) or "closing":
    /// its windows went at once and it asks nothing, but it takes its time to end (Stocks: 15 s). Nobody waits for that.
    static func quit(_ query: String, timeoutMs: Int) async throws -> [String: Any] {
        guard let app = AppResolver.findRunning(query) else { return ["state": "not-running"] }
        let id = app.bundleID.lowercased()
        if refused.contains(id) || id.hasPrefix("com.solomon.macpilot") || app.pid == ProcessInfo.processInfo.processIdentifier {
            throw NativeError.invalidArgs("\(app.name) is part of macOS or Jarvis and is not quit")
        }
        let running = app.runningApp, had = windows(app.pid)
        var bare: Date?
        if !running.terminate() && !running.isTerminated {
            throw NativeError.failed("\(app.name) refused to quit")
        }
        let deadline = Date().addingTimeInterval(Double(max(500, min(timeoutMs, 15000))) / 1000)
        // kill(pid, 0) as well: isTerminated changes on the main run loop, the process table at once.
        let gone = { running.isTerminated || (kill(app.pid, 0) != 0 && errno == ESRCH) }
        while !gone(), Date() < deadline {
            try? await Task.sleep(nanoseconds: 100_000_000)
            guard had > 0, windows(app.pid) == 0 else { bare = nil; continue }
            if bare == nil { bare = Date() }
            if let bare, Date().timeIntervalSince(bare) > 0.8, !gone() { return ["state": "closing", "name": app.name, "pid": Int(app.pid)] }
        }
        if gone() { return ["state": "quit", "name": app.name, "pid": Int(app.pid)] }
        return ["state": Answering.answers(app.pid) ? "running" : "hangs", "name": app.name, "pid": Int(app.pid)]
    }

    /// Its windows on the screen, a question it asks among them.
    private static func windows(_ pid: pid_t) -> Int {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return all.filter { $0[kCGWindowOwnerPID as String] as? pid_t == pid && ($0[kCGWindowLayer as String] as? Int ?? 0) < 20 }.count
    }
}
