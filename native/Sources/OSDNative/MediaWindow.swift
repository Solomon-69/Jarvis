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

    /// The boxes that hang in a window (choose a file, save, a question). Asked of the window itself; its contents are only looked through where
    /// that is harmless: never in a player's window (QuickTime Player's "Add Clip to End…" box was invisible, 27 Dec 2026).
    static func sheets(of win: AXUIElement) -> [AXUIElement] {
        if let told = AXHelpers.attr(win, "AXSheets") as? [AXUIElement], !told.isEmpty { return told }
        return isMedia(win) ? [] : AXHelpers.children(win).filter { AXHelpers.str($0, kAXRoleAttribute) == kAXSheetRole }
    }
}
