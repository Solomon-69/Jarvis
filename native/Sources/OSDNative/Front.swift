import AppKit
import ApplicationServices

/// Brings an app to the front and makes sure that it is there. Asking for it is refused now and then (another app has just been opened, a
/// box is open); then macOS itself opens the app once more, as a click in the Dock does. Work once went on in a Safari behind System Settings.
enum Front {
    static func isFront(_ pid: pid_t) -> Bool { NSWorkspace.shared.frontmostApplication?.processIdentifier == pid }

    static func bring(_ pid: pid_t) -> Bool {
        if isFront(pid) { return true }
        AXUIElementSetAttributeValue(AXUIElementCreateApplication(pid), kAXFrontmostAttribute as CFString, kCFBooleanTrue)
        if comes(pid, within: 0.4) { return true }
        guard let app = NSRunningApplication(processIdentifier: pid), let url = app.bundleURL else { return false }
        let how = NSWorkspace.OpenConfiguration()
        (how.activates, how.addsToRecentItems) = (true, false)
        NSWorkspace.shared.openApplication(at: url, configuration: how)
        return comes(pid, within: 1)
    }

    private static func comes(_ pid: pid_t, within: TimeInterval) -> Bool {
        let end = Date().addingTimeInterval(within)
        while Date() < end { if isFront(pid) { return true }; usleep(10_000) }
        return false
    }

    /// The window in front fills the screen, or no longer does; what it is afterwards is read back from the window.
    static func fullScreen(_ pid: pid_t, on: Bool) -> [String: Any] {
        guard let win = AXHelpers.mainWindowElement(pid: pid) else { return ["ok": false, "why": "no window"] }
        let was = AXHelpers.bool(win, "AXFullScreen")
        guard let was else { return ["ok": false, "why": "this window does not go full screen"] }
        if was == on { return ["ok": true, "was": was] }
        AXUIElementSetAttributeValue(win, "AXFullScreen" as CFString, on as CFBoolean)
        for _ in 0..<60 { if AXHelpers.bool(win, "AXFullScreen") == on { return ["ok": true, "was": was] }; usleep(20_000) }
        return ["ok": false, "why": "this window does not go full screen", "was": was]
    }
}
