import AppKit
import CoreGraphics

// A menu that hangs open (a panel's own menu, a right-click menu) takes only presses of the real mouse: one sent to the app goes to the
// window behind it and just closes the menu (Premiere Pro 2027, 26 Dec 2026). With the app in front, a click on such a menu is a real one.
enum OpenMenu {
    /// Clicks the point as the mouse would when an open menu of the app covers it; false: click the usual way.
    static func click(pid: pid_t, at p: CGPoint) -> Bool {
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid, covers(pid: pid, p) else { return false }
        let source = CGEventSource(stateID: .hidSystemState)
        for type in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
            guard let e = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: p, mouseButton: .left) else { return false }
            e.post(tap: .cghidEventTap)
            usleep(type == .mouseMoved ? 80_000 : 30_000)
        }
        return true
    }

    private static func covers(pid: pid_t, _ p: CGPoint) -> Bool {
        let menuLayer = Int(CGWindowLevelForKey(.popUpMenuWindow))
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return list.contains { w in
            guard w[kCGWindowOwnerPID as String] as? pid_t == pid, w[kCGWindowLayer as String] as? Int == menuLayer,
                  let b = w[kCGWindowBounds as String] as? NSDictionary, let frame = CGRect(dictionaryRepresentation: b) else { return false }
            return frame.contains(p)
        }
    }
}
