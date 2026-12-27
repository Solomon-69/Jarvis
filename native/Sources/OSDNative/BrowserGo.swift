import AppKit
import ApplicationServices
import Foundation
import OSDNativeSupport

/// Gives a browser an address the way a hand does, in one go: a new tab or the address field, the address, Return. Four separate keys took
/// 1.2 s with their checks; this takes about 0.15 s. Nothing is waited for after Return: the page is looked at by whoever needs it.
enum BrowserGo {
    /// `made`: the tab or window that this opened, so that it can be closed again and no other (Opened.swift).
    static func go(pid: pid_t, url: String, newTab: Bool, show: Bool) -> [String: Any] {
        let was = newTab ? Opened.made(pid: pid, window: false)?["tab"] as? String : nil
        var opens = Opens.nothing, r = send(pid: pid, url: url, newTab: newTab, show: show, opens: &opens)
        // The tab that was in front before is the person's, also when the new one did not come and the address went into theirs.
        if opens != .nothing, let made = Opened.made(pid: pid, window: opens == .window), opens == .window || made["tab"] as? String != was { r["made"] = made }
        return r
    }
    private enum Opens { case nothing, tab, window }

    private static func send(pid: pid_t, url: String, newTab: Bool, show: Bool, opens: inout Opens) -> [String: Any] {
        let ax = AXUIElementCreateApplication(pid)
        var newTab = newTab
        var front = NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
        if show, !front { // the page is what they asked to see, and in the background the address field does not take the keyboard
            front = Front.bring(pid)
        }
        if (AXHelpers.attr(ax, kAXWindowsAttribute) as? [AXUIElement])?.isEmpty != false { // every window is closed: a new one, with its own empty tab
            guard KeyInput.pressMenuKey(pid: pid, spec: "cmd+n") != nil || (front && (try? KeyInput.press(pid: pid, spec: "cmd+n")) != nil) else { return ["ok": false, "why": "no window"] }
            for _ in 0..<60 { usleep(20_000); if (AXHelpers.attr(ax, kAXWindowsAttribute) as? [AXUIElement])?.isEmpty == false { break } }
            newTab = false
            opens = .window
        }
        // The very page is in front already: a second tab of it would only cost memory (forty of them once slowed the whole Mac down).
        if newTab, let there = PageKeys.page(pid: pid)?["url"] as? String, AddressField.same(there, url) { return ["ok": true, "how": "there"] }
        let was = newTab ? field(ax).map { AXHelpers.str($0, kAXValueAttribute) } : nil
        let key = newTab ? "cmd+t" : "cmd+l"
        if front { guard (try? KeyInput.press(pid: pid, spec: key)) != nil else { return ["ok": false, "why": "key"] } }
        else if KeyInput.pressMenuKey(pid: pid, spec: key) == nil { return ["ok": false, "why": "menu"] }
        if newTab { opens = .tab }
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
        if AXHelpers.str(f, kAXValueAttribute) != url, AXHelpers.str(f, kAXValueAttribute).hasPrefix(url), field(ax) != nil { try? KeyInput.press(pid: pid, spec: "forwarddelete"); usleep(20_000) } // what the browser added from its history
        guard AXHelpers.str(f, kAXValueAttribute).hasPrefix(url) else { return ["ok": false, "why": "the field shows something else"] }
        // Safari sometimes answers "done" to the confirming and stays on its empty tab with the address in the field: then Return is pressed.
        if AXUIElementPerformAction(f, kAXConfirmAction as CFString) == .success, taken(ax, url) { return ["ok": true] }
        for _ in 0..<2 where field(ax) != nil {
            guard (try? KeyInput.press(pid: pid, spec: "return")) != nil else { return ["ok": false, "why": "return"] }
            if taken(ax, url) { return ["ok": true, "how": "return"] }
        }
        return field(ax) == nil ? ["ok": true] : ["ok": false, "why": "the browser did not take the address"]
    }

    /// The browser took the address: its field has let go of the keyboard, or no longer holds what was put in.
    private static func taken(_ app: AXUIElement, _ url: String) -> Bool {
        for _ in 0..<25 {
            guard let f = field(app), AXHelpers.str(f, kAXValueAttribute).hasPrefix(url) else { return true }
            usleep(10_000)
        }
        return false
    }

    private static func field(_ app: AXUIElement) -> AXUIElement? {
        guard let v = AXHelpers.attr(app, kAXFocusedUIElementAttribute), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
        let el = v as! AXUIElement
        return ["AXTextField", "AXComboBox"].contains(AXHelpers.str(el, kAXRoleAttribute)) && PageKeys.inToolbar(el) ? el : nil
    }
}
