import AppKit
import ApplicationServices

/// Notification banners and alerts (top right). Each one is an element whose subrole says so; its buttons may show only under the pointer,
/// so the actions macOS gives it by name (Close, Clear All, Snooze, Reply) are what is pressed. Nothing is hovered.
extension PopupWatcher {
    static let banners = "com.apple.notificationcenterui"

    static var locked: Bool { ((CGSessionCopyCurrentDictionary() as? [String: Any])?["CGSSessionScreenIsLocked"] as? Bool) == true }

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
