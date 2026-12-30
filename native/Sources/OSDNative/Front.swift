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

    /// The window in front fills the screen, or no longer does (no wish: the other way round); what it is afterwards is read back from the window.
    static func fullScreen(_ pid: pid_t, on wish: Bool?) -> [String: Any] {
        guard let win = AXHelpers.mainWindowElement(pid: pid) else { return ["ok": false, "why": "no window"] }
        let was = AXHelpers.bool(win, "AXFullScreen")
        guard let was else { return ["ok": false, "why": "this window does not go full screen"] }
        let on = wish ?? !was
        if was == on { return ["ok": true, "was": was, "on": on] }
        // A window that is still growing says "small" at once and is full screen again when the movement ends (30 Dec 2026, Maps). So leaving
        // counts only once the answer has stayed the same for a while; until then the wish is sent again.
        let steady = on ? 1 : 45
        var same = 0
        for i in 0..<250 {
            if AXHelpers.bool(win, "AXFullScreen") == on { same += 1; if same >= steady { return ["ok": true, "was": was, "on": on] } } else {
                if same > 0 || i % 20 == 0 { AXUIElementSetAttributeValue(win, "AXFullScreen" as CFString, on as CFBoolean) }
                same = 0
            }
            usleep(20_000)
        }
        return ["ok": false, "why": on ? "this window does not go full screen" : "the window is still full screen", "was": was]
    }
}
