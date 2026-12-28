// A clean stage for a task: every app but those to keep is hidden, and Claude goes into the Dock. Nothing is quit, so nothing unsaved is lost.
import AppKit
import ApplicationServices

@MainActor
enum ClearStage {
    private static let own: Set<String> = ["com.solomon.macpilot"], docked: Set<String> = ["com.anthropic.claudefordesktop"]

    /// `keep`: names or bundle ids. `front`: the app in front belongs to the task too.
    static func run(keep: [String], front: Bool) -> [String: Any] {
        let start = Date(), wanted = Set(keep.map { $0.lowercased().replacingOccurrences(of: ".app", with: "") })
        var hidden: [String] = [], down: [String] = [], apps: [[String: Any]] = []
        for app in NSWorkspace.shared.runningApplications where app.activationPolicy == .regular && !app.isHidden {
            let id = app.bundleIdentifier ?? "", names = [app.localizedName, app.bundleURL?.deletingPathExtension().lastPathComponent, id].compactMap { $0?.lowercased() }
            if own.contains(id) || (front && app.isActive) || names.contains(where: wanted.contains) { continue }
            let name = app.localizedName ?? id
            if docked.contains(id) { if minimise(app.processIdentifier) { down.append(name) }; continue }
            let closed = isPrivate(id, app.processIdentifier)
            _ = app.hide() // it answers false also when it does it
            hidden.append(name)
            apps.append(["name": name, "id": id, "private": closed])
        }
        return ["hidden": hidden, "apps": apps, "docked": down, "ms": Date().timeIntervalSince(start) * 1000]
    }

    /// A private window of Safari keeps nothing: its pages could not be brought back. Its windows carry the word in their name.
    private static func isPrivate(_ id: String, _ pid: pid_t) -> Bool {
        guard id == "com.apple.Safari" || id == "com.google.Chrome" || id == "org.mozilla.firefox" || id == "com.brave.Browser" || id == "com.microsoft.edgemac" else { return false }
        let el = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(el, 0.2)
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(el, kAXWindowsAttribute as CFString, &value) == .success, let windows = value as? [AXUIElement] else { return true }
        return windows.contains { w in
            let words = [AXHelpers.str(w, kAXTitleAttribute), AXHelpers.str(w, kAXDescriptionAttribute), AXHelpers.str(w, kAXIdentifierAttribute)].joined(separator: " ").lowercased()
            return ["private", "privé", "privad", "incognito"].contains { words.contains($0) }
        }
    }

    private static func minimise(_ pid: pid_t) -> Bool {
        let el = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(el, 0.2)
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(el, kAXWindowsAttribute as CFString, &value) == .success, let windows = value as? [AXUIElement] else { return false }
        var any = false
        for w in windows where AXHelpers.bool(w, kAXMinimizedAttribute) != true {
            if AXUIElementSetAttributeValue(w, kAXMinimizedAttribute as CFString, kCFBooleanTrue) == .success { any = true }
        }
        return any
    }
}
