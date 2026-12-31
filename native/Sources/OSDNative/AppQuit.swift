import AppKit
import ApplicationServices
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
        let running = app.runningApp, had = windows(app.pid), asked = questions(app.pid).count
        var bare: Date?, asks: Date?
        if !running.terminate() && !running.isTerminated {
            throw NativeError.failed("\(app.name) refused to quit")
        }
        let deadline = Date().addingTimeInterval(Double(max(500, min(timeoutMs, 15000))) / 1000)
        // kill(pid, 0) as well: isTerminated changes on the main run loop, the process table at once.
        let gone = { running.isTerminated || (kill(app.pid, 0) != 0 && errno == ESRCH) }
        while !gone(), Date() < deadline {
            try? await Task.sleep(nanoseconds: 100_000_000)
            // A question that stands is the answer: Chess asked about two unsaved games at once and was waited for 9 s (31 Dec 2026).
            if questions(app.pid).count > asked { if asks == nil { asks = Date() } } else { asks = nil }
            if let asks, Date().timeIntervalSince(asks) > 0.7, !gone() { break }
            guard had > 0, windows(app.pid) == 0 else { bare = nil; continue }
            if bare == nil { bare = Date() }
            if let bare, Date().timeIntervalSince(bare) > 0.8, !gone() { return ["state": "closing", "name": app.name, "pid": Int(app.pid)] }
        }
        if gone() { return ["state": "quit", "name": app.name, "pid": Int(app.pid)] }
        let now = asks == nil ? [] : questions(app.pid)
        if let question = now.first { return ["state": "running", "name": app.name, "pid": Int(app.pid), "asks": words(of: question)] }
        return ["state": Answering.answers(app.pid) ? "running" : "hangs", "name": app.name, "pid": Int(app.pid)]
    }

    /// Alerts and sheets of its windows.
    private static func questions(_ pid: pid_t) -> [AXUIElement] {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.3)
        let all = AXHelpers.attr(app, kAXWindowsAttribute) as? [AXUIElement] ?? []
        return all.flatMap { win in
            ([kAXDialogSubrole, kAXSystemDialogSubrole].contains(AXHelpers.str(win, kAXSubroleAttribute)) ? [win] : [])
                + AXHelpers.children(win).filter { AXHelpers.str($0, kAXRoleAttribute) == kAXSheetRole }
        }
    }

    /// What a question says and the buttons it offers: "Save the changes? [Cancel] [Save]".
    private static func words(of question: AXUIElement) -> String {
        var texts: [String] = [], buttons: [String] = [], left = 80
        func look(_ e: AXUIElement, _ depth: Int) {
            guard depth < 5, left > 0 else { return }
            left -= 1
            switch AXHelpers.str(e, kAXRoleAttribute) {
            case kAXStaticTextRole: let t = AXHelpers.str(e, kAXValueAttribute); if !t.isEmpty { texts.append(t) }
            case kAXButtonRole: let t = AXHelpers.str(e, kAXTitleAttribute); if !t.isEmpty { buttons.append("[\(t)]") }
            default: AXHelpers.children(e).forEach { look($0, depth + 1) }
            }
        }
        look(question, 0)
        return (texts + buttons).joined(separator: " ").prefix(400).description
    }

    /// Its windows on the screen, a question it asks among them.
    private static func windows(_ pid: pid_t) -> Int {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return all.filter { $0[kCGWindowOwnerPID as String] as? pid_t == pid && ($0[kCGWindowLayer as String] as? Int ?? 0) < 20 }.count
    }
}
