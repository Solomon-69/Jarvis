import ApplicationServices
import Foundation
import OSDNativeSupport

/// Media windows (see MediaDocument): decided from window-level attributes only, never children.
enum MediaWindow {
    static func isMedia(_ win: AXUIElement) -> Bool {
        guard AXHelpers.str(win, kAXRoleAttribute) == "AXWindow",
              let raw = AXHelpers.attr(win, kAXDocumentAttribute) as? String, !raw.isEmpty else { return false }
        return MediaDocument.isAudiovisual(URL(string: raw))
    }

    /// The boxes that hang in a window (choose a file, save, a question). A player's window is never looked through for them: what has the keyboard
    /// and what is at a point of it lead there as well (QuickTime Player's "Add Clip to End…" box was invisible, 27 Dec 2026).
    static func sheets(of win: AXUIElement) -> [AXUIElement] {
        guard isMedia(win) else { return AXHelpers.children(win).filter { AXHelpers.str($0, kAXRoleAttribute) == kAXSheetRole } }
        var pid: pid_t = 0
        guard AXUIElementGetPid(win, &pid) == .success else { return [] }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 1)
        if let focus = AXHelpers.attr(app, kAXFocusedUIElementAttribute), let sheet = sheet(above: focus as! AXUIElement, in: win) { return [sheet] }
        guard let f = AXHelpers.frame(win) else { return [] }
        for share in [0.5, 0.25] {
            var hit: AXUIElement?
            if AXUIElementCopyElementAtPosition(app, Float(f.midX), Float(f.minY + f.height * share), &hit) == .success, let hit, let sheet = sheet(above: hit, in: win) { return [sheet] }
        }
        return []
    }

    private static func sheet(above start: AXUIElement, in win: AXUIElement) -> AXUIElement? {
        var one = start
        for _ in 0..<30 {
            guard let up = AXHelpers.attr(one, kAXParentAttribute), CFGetTypeID(up) == AXUIElementGetTypeID() else { return nil }
            let parent = up as! AXUIElement
            if AXHelpers.str(one, kAXRoleAttribute) == kAXSheetRole { return CFEqual(parent, win) ? one : nil }
            one = parent
        }
        return nil
    }
}
