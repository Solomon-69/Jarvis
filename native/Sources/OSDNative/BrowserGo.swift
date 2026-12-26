import AppKit
import ApplicationServices
import Foundation

/// Gives a browser an address the way a hand does, in one go: a new tab or the address field, the address, Return. Four separate keys took
/// 1.2 s with their checks; this takes about 0.15 s. Nothing is waited for after Return: the page is looked at by whoever needs it.
enum BrowserGo {
    static func go(pid: pid_t, url: String, newTab: Bool, show: Bool) -> [String: Any] {
        let ax = AXUIElementCreateApplication(pid)
        var front = NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
        if show, !front { // the page is what they asked to see, and in the background the address field does not take the keyboard
            AXUIElementSetAttributeValue(ax, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
            for _ in 0..<40 where !front { usleep(10_000); front = NSWorkspace.shared.frontmostApplication?.processIdentifier == pid }
        }
        let was = newTab ? field(ax).map { AXHelpers.str($0, kAXValueAttribute) } : nil
        let key = newTab ? "cmd+t" : "cmd+l"
        if front { guard (try? KeyInput.press(pid: pid, spec: key)) != nil else { return ["ok": false, "why": "key"] } }
        else if KeyInput.pressMenuKey(pid: pid, spec: key) == nil { return ["ok": false, "why": "menu"] }
        // The address field has the keyboard once the tab is there; a new tab shows it empty.
        var at: AXUIElement?
        for n in 0..<40 {
            usleep(15_000)
            guard let f = field(ax) else { continue }
            let now = AXHelpers.str(f, kAXValueAttribute)
            if !newTab || now.isEmpty || now != was || n > 14 { at = f; break }
        }
        guard let f = at else { return ["ok": false, "why": "no address field"] }
        AXUIElementSetAttributeValue(f, kAXValueAttribute as CFString, url as CFString)
        if AXHelpers.str(f, kAXValueAttribute) != url {
            guard field(ax) != nil else { return ["ok": false, "why": "the address field lost the keyboard"] } // never into the page
            guard (try? TextInput.type(pid: pid, text: url)) != nil else { return ["ok": false, "why": "typing"] }
            usleep(20_000)
        }
        guard AXHelpers.str(f, kAXValueAttribute).hasPrefix(url) else { return ["ok": false, "why": "the field shows something else"] }
        if AXUIElementPerformAction(f, kAXConfirmAction as CFString) != .success { guard (try? KeyInput.press(pid: pid, spec: "return")) != nil else { return ["ok": false, "why": "return"] } }
        return ["ok": true]
    }

    private static func field(_ app: AXUIElement) -> AXUIElement? {
        guard let v = AXHelpers.attr(app, kAXFocusedUIElementAttribute), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
        let el = v as! AXUIElement
        return ["AXTextField", "AXComboBox"].contains(AXHelpers.str(el, kAXRoleAttribute)) && PageKeys.inToolbar(el) ? el : nil
    }
}
