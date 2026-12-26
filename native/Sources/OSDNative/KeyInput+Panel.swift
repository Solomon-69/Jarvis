import AppKit
import ApplicationServices
import CoreGraphics

// Keys for the box in which a file is opened or saved. macOS draws that box in a process of its own, inside the window of the app. Most apps
// pass on a key that was sent to them; Adobe's do not, so its "go to folder" never came up (Premiere Pro 2027, 26 Dec 2026). With the app in
// front the key is pressed like one of the keyboard, and macOS itself brings it to the box.
extension KeyInput {
    /// Presses the key as the keyboard would, when such a box is open in the app in front; false: send it the usual way.
    static func pressInPanel(pid: pid_t, keyCode: CGKeyCode, flags: CGEventFlags, unicode: [UniChar]?, paceUs: useconds_t) -> Bool {
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid, isFileBox(pid: pid) else { return false }
        let source = CGEventSource(stateID: .hidSystemState)
        for isDown in [true, false] {
            guard let e = CGEvent(keyboardEventSource: source, virtualKey: keyCode, keyDown: isDown) else { return false }
            e.flags = flags
            if let u = unicode, !u.isEmpty { u.withUnsafeBufferPointer { e.keyboardSetUnicodeString(stringLength: $0.count, unicodeString: $0.baseAddress) } }
            e.post(tap: .cghidEventTap)
            usleep(max(paceUs, 12_000))
        }
        return true
    }

    private static func isFileBox(pid: pid_t) -> Bool {
        guard let win = AXHelpers.mainWindowElement(pid: pid) else { return false }
        return ["save-panel", "open-panel"].contains(AXHelpers.str(win, kAXIdentifierAttribute).lowercased())
    }
}
