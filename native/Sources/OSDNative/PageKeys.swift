import ApplicationServices
import Foundation
import OSDNativeSupport

/// A browser that just opened a page keeps the keyboard in its address field, so arrows meant for the page (a game, a slide show, scrolling)
/// go nowhere. Such a key first gives the keyboard to the page, unless something was typed in the field: then the arrows pick a suggestion.
enum PageKeys {
    private static let keys: Set<String> = ["up", "down", "left", "right", "space", "pageup", "pagedown", "home", "end"]

    static func reachPage(pid: pid_t, spec: String) {
        guard keys.contains(spec), let field = element(AXUIElementCreateApplication(pid), kAXFocusedUIElementAttribute),
              ["AXTextField", "AXComboBox"].contains(AXHelpers.str(field, kAXRoleAttribute)), inToolbar(field),
              let win = AXHelpers.mainWindowElement(pid: pid) else { return }
        // A browser builds the tree of its page only when it is first asked for it.
        var found = AXSettle.webArea(win, depth: 0)
        for _ in 0..<10 where found == nil { usleep(60_000); found = AXSettle.webArea(win, depth: 0) }
        guard let page = found else { return }
        var url: CFTypeRef?
        AXUIElementCopyAttributeValue(page, "AXURL" as CFString, &url)
        guard AddressField.untouched(AXHelpers.str(field, kAXValueAttribute), url: (url as? URL)?.absoluteString ?? "") else { return }
        if AXUIElementSetAttributeValue(page, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success { usleep(200_000) } // the page takes the first press only once it has the keyboard
    }

    /// The page in the window of a browser: its address, name and whether it has loaded. nil when there is none to read yet.
    static func page(pid: pid_t) -> [String: Any]? {
        guard let win = AXHelpers.mainWindowElement(pid: pid) else { return ["none": "no window"] }
        guard let page = AXSettle.webArea(win, depth: 0) else { return ["none": "\(AXHelpers.str(win, kAXTitleAttribute)): \(AXHelpers.children(win).map { AXHelpers.str($0, kAXRoleAttribute) }.joined(separator: " "))"] }
        let url = (AXHelpers.attr(page, "AXURL") as? URL)?.absoluteString ?? ""
        return ["url": url, "title": AXHelpers.str(win, kAXTitleAttribute), "loaded": AXHelpers.bool(page, "AXLoaded") ?? true]
    }

    private static func element(_ el: AXUIElement, _ name: String) -> AXUIElement? {
        guard let v = AXHelpers.attr(el, name), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
        return (v as! AXUIElement)
    }

    static func inToolbar(_ e: AXUIElement) -> Bool {
        var at = e
        for _ in 0..<8 {
            guard let up = element(at, kAXParentAttribute) else { return false }
            let role = AXHelpers.str(up, kAXRoleAttribute)
            if role == "AXToolbar" { return true }
            if role == "AXWebArea" || role == "AXWindow" { return false }
            at = up
        }
        return false
    }
}
