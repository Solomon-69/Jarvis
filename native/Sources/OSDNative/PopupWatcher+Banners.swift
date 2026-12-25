import AppKit
import ApplicationServices

/// Notification banners and alerts (top right). Each one is an element whose subrole says so; its buttons may show only under the pointer,
/// so the actions macOS gives it by name (Close, Clear All, Snooze, Reply) are what is pressed. Nothing is hovered.
extension PopupWatcher {
    static let banners = "com.apple.notificationcenterui"

    static var locked: Bool { ((CGSessionCopyCurrentDictionary() as? [String: Any])?["CGSSessionScreenIsLocked"] as? Bool) == true }

    /// Opens or closes Notification Centre by the clock in the menu bar, where a banner goes after its few seconds. True when it is as asked.
    static func center(open want: Bool) -> Bool {
        if centerIsOpen == want { return true }
        guard let clock else { return false }
        AXUIElementPerformAction(clock, kAXPressAction as CFString)
        for _ in 0..<25 { usleep(60_000); if centerIsOpen == want { if want { usleep(250_000) }; return true } }
        return false
    }

    private static var centerIsOpen: Bool {
        guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: banners).first else { return false }
        return !((AXHelpers.attr(AXUIElementCreateApplication(app.processIdentifier), kAXWindowsAttribute) as? [AXUIElement]) ?? []).isEmpty
    }

    private static var clock: AXUIElement? {
        for host in ["com.apple.MenuBarAgent", "com.apple.controlcenter"] { // macOS 27, and the systems before it
            guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: host).first,
                  let bar = AXHelpers.attr(AXUIElementCreateApplication(app.processIdentifier), "AXExtrasMenuBar"), CFGetTypeID(bar) == AXUIElementGetTypeID() else { continue }
            var queue = [bar as! AXUIElement], n = 0
            while !queue.isEmpty, n < 200 {
                let e = queue.removeFirst(); n += 1
                if AXHelpers.str(e, kAXIdentifierAttribute) == "com.apple.menuextra.clock" { return e }
                queue += AXHelpers.children(e)
            }
        }
        return nil
    }

    static func readBanners(_ windows: [AXUIElement], pid: pid_t, app: String, name: String) -> [Popup] {
        var found: [Popup] = [], queue = windows, n = 0
        while !queue.isEmpty, n < 300, found.count < 8 {
            let e = queue.removeFirst(); n += 1
            guard AXHelpers.str(e, kAXSubroleAttribute).hasPrefix("AXNotificationCenter") else { queue += AXHelpers.children(e); continue }
            if let p = banner(e, pid: pid, app: app, name: name) { found.append(p) }
        }
        return found
    }

    private static func banner(_ e: AXUIElement, pid: pid_t, app: String, name: String) -> Popup? {
        var texts: [String] = [], buttons = named(e), queue = AXHelpers.children(e), n = 0
        while !queue.isEmpty, n < 60 {
            let c = queue.removeFirst(); n += 1
            let role = AXHelpers.str(c, kAXRoleAttribute)
            if role == "AXStaticText" { texts.append(AXHelpers.str(c, kAXValueAttribute)) }
            if role == "AXButton" || role == "AXMenuButton" {
                let t = [kAXTitleAttribute, kAXDescriptionAttribute].map { AXHelpers.str(c, $0) }.first { !$0.isEmpty } ?? ""
                if !t.isEmpty, !buttons.contains(where: { $0.title == t }) { buttons.append(Button(el: c, title: t, isDefault: false, isCancel: false)) }
            }
            queue += AXHelpers.children(c)
        }
        guard !buttons.isEmpty else { return nil }
        let words = texts.filter { !$0.isEmpty }.joined(separator: " ")
        return Popup(pid: pid, app: app, name: name, kind: "banner", box: e, title: "", text: String((words.isEmpty ? AXHelpers.str(e, kAXDescriptionAttribute) : words).prefix(400)), buttons: buttons)
    }

    /// The actions macOS added by name: "Name:Close\nTarget:0x0\nSelector:(null)".
    private static func named(_ e: AXUIElement) -> [Button] {
        var list: CFArray?
        guard AXUIElementCopyActionNames(e, &list) == .success else { return [] }
        return (list as? [String] ?? []).compactMap { a in
            guard a.hasPrefix("Name:"), let t = a.dropFirst(5).split(separator: "\n").first, !t.isEmpty else { return nil }
            return Button(el: e, title: String(t), isDefault: false, isCancel: false, action: a)
        }
    }
}
