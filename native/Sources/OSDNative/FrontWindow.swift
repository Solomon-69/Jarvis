import AppKit
import ApplicationServices

/// The window of an app that a person sees in front. Safari once went on naming its other window as the main one (27 Dec 2026): Jarvis read a
/// page that was behind, could not find what it was asked about, and mixed the user's windows to get out of it.
enum FrontWindow {
    /// `named`: what the app calls its main window. The same, unless another ordinary window of it lies in front; that one is then made the main one.
    static func seen(_ appEl: AXUIElement, pid: pid_t, named: AXUIElement) -> AXUIElement {
        guard AXHelpers.str(named, kAXSubroleAttribute) == kAXStandardWindowSubrole as String,
              let all = AXHelpers.attr(appEl, kAXWindowsAttribute) as? [AXUIElement], all.count > 1,
              let mine = AXHelpers.windowID(of: named), let front = frontID(pid), front != mine,
              let win = all.first(where: { AXHelpers.windowID(of: $0) == front }),
              AXHelpers.str(win, kAXSubroleAttribute) == kAXStandardWindowSubrole as String, AXHelpers.bool(win, kAXMinimizedAttribute) != true else { return named }
        AXUIElementSetAttributeValue(win, kAXMainAttribute as CFString, kCFBooleanTrue)
        return win
    }

    /// The first ordinary window of the app on the screen, from front to back.
    private static func frontID(_ pid: pid_t) -> CGWindowID? {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        for w in list where w[kCGWindowOwnerPID as String] as? pid_t == pid && (w[kCGWindowLayer as String] as? Int) == 0 {
            guard let b = w[kCGWindowBounds as String] as? [String: Any], let r = CGRect(dictionaryRepresentation: b as CFDictionary), r.width > 100, r.height > 100,
                  (w[kCGWindowAlpha as String] as? Double ?? 1) > 0.05 else { continue }
            return w[kCGWindowNumber as String] as? CGWindowID
        }
        return nil
    }
}
