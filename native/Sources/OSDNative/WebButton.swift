// A button of a web page found by its exact words and pressed: for what stands there only for a moment, such as "Skip" on a video's advert.
import AppKit
import ApplicationServices

enum WebButton {
    private static let most = 6000
    static func press(pid: pid_t, names: Set<String>) -> [String: Any] {
        let ax = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(ax, 0.5)
        guard let window = AXHelpers.attr(ax, kAXFocusedWindowAttribute) ?? AXHelpers.attr(ax, kAXMainWindowAttribute), CFGetTypeID(window) == AXUIElementGetTypeID() else { return ["pressed": ""] }
        var queue = [window as! AXUIElement], seen = 0
        while !queue.isEmpty, seen < most {
            let e = queue.removeFirst()
            seen += 1
            if AXHelpers.str(e, kAXRoleAttribute) == kAXButtonRole as String {
                let own = [kAXTitleAttribute, kAXDescriptionAttribute].map { AXHelpers.str(e, $0).trimmingCharacters(in: .whitespaces) }
                if let hit = own.first(where: { names.contains($0.lowercased()) }), AXUIElementPerformAction(e, kAXPressAction as CFString) == .success { return ["pressed": hit, "seen": seen] }
                continue
            }
            queue.append(contentsOf: AXHelpers.children(e))
        }
        return ["pressed": "", "seen": seen]
    }
}
