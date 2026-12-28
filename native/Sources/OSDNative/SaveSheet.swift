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

    /// Is there anything in its windows that has not been saved, or a question open? A document app marks its close button as edited.
    static func unsaved(pid: pid_t) -> Bool {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 1)
        guard let wins = AXHelpers.attr(app, kAXWindowsAttribute) as? [AXUIElement] else { return true } // it does not answer: then nobody knows
        return wins.contains { win in
            if !MediaWindow.sheets(of: win).isEmpty || AXHelpers.bool(win, kAXModalAttribute) == true || neverNamed(AXHelpers.str(win, kAXTitleAttribute)) { return true }
            guard let button = AXHelpers.attr(win, kAXCloseButtonAttribute), CFGetTypeID(button) == AXUIElementGetTypeID() else { return false }
            return AXHelpers.bool(button as! AXUIElement, kAXEditedAttribute) == true
        }
    }

    /// A page nobody has named yet: TextEdit and its like show no dot in the close button for it, and still ask before they quit (28 Dec 2026).
    static func neverNamed(_ title: String) -> Bool {
        title.range(of: #"^(?:Untitled|Sans titre|Sin t[ií]tulo|Ohne Titel|Senza titolo|未命名)(?:[ -]?\d+)?(?:$|\.| [—–-])"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// The question an app asks instead of quitting is answered with its own Cancel, so that nothing is left on the screen and nothing is lost.
    static func cancel(pid: pid_t) -> Bool {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 1)
        for win in (AXHelpers.attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? [] {
            for box in [win] + MediaWindow.sheets(of: win) {
                guard let b = AXHelpers.attr(box, kAXCancelButtonAttribute), CFGetTypeID(b) == AXUIElementGetTypeID() else { continue }
                if AXUIElementPerformAction(b as! AXUIElement, kAXPressAction as CFString) == .success { return true }
            }
        }
        return false
    }

    private static func find(pid: pid_t, _ id: String) -> AXUIElement? {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 1)
        for win in (AXHelpers.attr(app, kAXWindowsAttribute) as? [AXUIElement]) ?? [] {
            let sheets = MediaWindow.sheets(of: win)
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
