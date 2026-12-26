import AppKit
import ApplicationServices

/// The question of a closing app that is a save panel at the same time ("Do you want to keep this new document?"): gives the document a name
/// and presses Save, without the app coming to the front, so that several apps can be closed at the same moment. The parts of macOS's own
/// panel have the same identifiers in every app and language. Where the file goes is the panel's choice; the service moves it (close-all.js).
enum SaveSheet {
    static func save(pid: pid_t, name: String) -> [String: Any] {
        guard let field = find(pid: pid, "saveAsNameTextField") else { return ["sheet": false] }
        let was = AXHelpers.str(field, kAXValueAttribute), ending = (was as NSString).pathExtension
        let wanted = ending.isEmpty ? name : "\(name).\(ending)"
        AXUIElementSetAttributeValue(field, kAXFocusedAttribute as CFString, kCFBooleanTrue)
        guard AXUIElementSetAttributeValue(field, kAXValueAttribute as CFString, wanted as CFString) == .success, AXHelpers.str(field, kAXValueAttribute) == wanted,
              let ok = find(pid: pid, "OKButton") else { return ["sheet": true, "saved": false] }
        let place = find(pid: pid, "where popup").map { AXHelpers.str($0, kAXValueAttribute) } ?? ""
        guard AXUIElementPerformAction(ok, kAXPressAction as CFString) == .success else { return ["sheet": true, "saved": false] }
        for _ in 0..<60 {
            usleep(30_000)
            guard let now = find(pid: pid, "saveAsNameTextField") else { return ["sheet": true, "saved": true, "name": wanted, "place": place] }
            if AXHelpers.str(now, kAXValueAttribute) != wanted { return ["sheet": true, "saved": true, "name": wanted, "place": place] } // already the next document's
        }
        return ["sheet": true, "saved": false]
    }

    private static func find(pid: pid_t, _ id: String) -> AXUIElement? {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 1)
        for win in (AXHelpers.attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? [] {
            let sheets = AXHelpers.children(win).filter { AXHelpers.str($0, kAXRoleAttribute) == kAXSheetRole as String }
            for box in sheets.isEmpty && AXHelpers.str(win, kAXSubroleAttribute) == kAXDialogSubrole as String ? [win] : sheets { if let hit = search(box, id, 0) { return hit } }
        }
        return nil
    }

    private static func search(_ el: AXUIElement, _ id: String, _ depth: Int) -> AXUIElement? {
        if AXHelpers.str(el, kAXIdentifierAttribute) == id { return el }
        guard depth < 6 else { return nil }
        for kid in AXHelpers.children(el) { if let hit = search(kid, id, depth + 1) { return hit } }
        return nil
    }
}
