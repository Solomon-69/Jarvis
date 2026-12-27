import ApplicationServices
import Foundation

/// Cmd+W in Safari closes the tab when a person presses it, and the whole window when the key comes to it straight from another program: Safari takes itself
/// for not in front, and then the same key means "Close Window", with every tab in it. So the tab in front is closed by its own close button instead.
enum TabClose {
    private static let keys: Set<String> = ["cmd+w", "command+w", "super+w", "meta+w"]
    static func means(_ spec: String) -> Bool { keys.contains(spec.lowercased()) }

    /// Closes the tab in front. nil when the window has no row of tabs: then the key itself is right.
    static func closeCurrent(pid: pid_t) -> Bool? {
        guard let win = AXHelpers.mainWindowElement(pid: pid), let bar = find(win, depth: 0, where: { id($0).hasPrefix("TabBar?") }) else { return nil }
        let tabs = AXHelpers.children(bar).filter { id($0).hasPrefix("TabBarTab?") }
        guard tabs.count > 1 else { return nil }
        guard let tab = tabs.first(where: { id($0).contains("isActive=true") }) ?? tabs.first(where: { (AXHelpers.attr($0, kAXValueAttribute) as? NSNumber)?.intValue == 1 }) else { return false }
        var names: CFArray?
        guard AXUIElementCopyActionNames(tab, &names) == .success, let close = (names as? [String])?.first(where: { $0.hasPrefix("Name:") }) else { return false }
        guard AXUIElementPerformAction(tab, close as CFString) == .success else { return false }
        for _ in 0..<20 { // seen to be gone
            if AXHelpers.children(bar).filter({ id($0).hasPrefix("TabBarTab?") }).count < tabs.count || find(win, depth: 0, where: { id($0).hasPrefix("TabBar?") }) == nil { return true }
            usleep(30_000)
        }
        return false
    }

    private static func id(_ el: AXUIElement) -> String { AXHelpers.str(el, kAXIdentifierAttribute) }

    /// Not into pages: they are large, and hold no tabs of the browser.
    private static func find(_ el: AXUIElement, depth: Int, where ok: (AXUIElement) -> Bool) -> AXUIElement? {
        if ok(el) { return el }
        guard depth < 8, AXHelpers.str(el, kAXRoleAttribute) != "AXWebArea" else { return nil }
        for c in AXHelpers.children(el) { if let hit = find(c, depth: depth + 1, where: ok) { return hit } }
        return nil
    }
}
