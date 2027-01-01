import AppKit
import ApplicationServices
import Carbon
import Foundation
import os
import OSDNativeSupport

/// The address field of a browser that draws its own controls (Chrome and its relatives). Text written into it from outside is shown, but the browser
/// does not count it as typed: Return then opens what was there before (1 January 2027). Such a field gets real keys while the browser is in front.
enum AddressKeys {
    private static let known = OSAllocatedUnfairLock(initialState: [pid_t: Bool]())

    static func wanted(pid: pid_t, _ el: AXUIElement) -> Bool {
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid, ["AXTextField", "AXComboBox"].contains(AXHelpers.str(el, kAXRoleAttribute)) else { return false }
        return drawsItsOwn(pid) && PageKeys.inToolbar(el)
    }

    /// A browser finishes an address by itself, with the rest selected: Return would open that longer one. The rest goes, what was typed stays.
    static func dropCompletion(_ el: AXUIElement, typed text: String) {
        for _ in 0..<6 {
            usleep(25_000)
            let rest = AXHelpers.str(el, kAXSelectedTextAttribute)
            guard AddressField.completed(AXHelpers.str(el, kAXValueAttribute), typed: text, selected: rest) else { continue }
            var pid: pid_t = 0
            AXUIElementGetPid(el, &pid)
            try? KeyInput.postKey(pid: pid, keyCode: CGKeyCode(kVK_ForwardDelete), chars: "\u{f728}", charsIgnoring: "\u{f728}")
            usleep(40_000)
            return
        }
    }

    /// Its framework brings a program of its own that draws pages.
    private static func drawsItsOwn(_ pid: pid_t) -> Bool {
        if let yes = known.withLock({ $0[pid] }) { return yes }
        let files = FileManager.default, dir = NSRunningApplication(processIdentifier: pid)?.bundleURL?.appendingPathComponent("Contents/Frameworks")
        let yes = dir.map { dir in
            ((try? files.contentsOfDirectory(atPath: dir.path)) ?? []).contains { name in
                name.hasSuffix(" Framework.framework") && ((try? files.contentsOfDirectory(atPath: dir.appendingPathComponent("\(name)/Versions/Current/Helpers").path)) ?? []).contains { $0.hasSuffix("Helper (Renderer).app") }
            }
        } ?? false
        known.withLock { if $0.count > 64 { $0.removeAll() }; $0[pid] = yes }
        return yes
    }
}
