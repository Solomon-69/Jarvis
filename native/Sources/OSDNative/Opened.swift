import AppKit
import ApplicationServices
import Foundation

/// What is open, so that the service can tell what its own steps opened (src/agent/opened.js), and the closing of exactly those windows and tabs.
/// Nothing here decides whose a window is, and nothing is closed that has unsaved work or asks something.
enum Opened {
    private static let own = "com.solomon.macpilot", most = 400, notBrowser = 0.25
    private static let lock = NSLock()
    nonisolated(unsafe) private static var names = [ActionProbe.Key: String](), count = 0

    /// The apps of this Mac that open web pages.
    private static let webApps = Set(NSWorkspace.shared.urlsForApplications(toOpen: URL(string: "https://example.com")!).compactMap { Bundle(url: $0)?.bundleIdentifier })

    /// A tab has no number of its own: it gets one here for as long as this helper runs, and is known again by it. After a new start nothing is known, so nothing is closed.
    private static func name(_ el: AXUIElement) -> String {
        lock.withLock {
            let key = ActionProbe.Key(el: el)
            if let n = names[key] { return n }
            if names.count >= most { names.removeAll() } // forgotten tabs stay open
            count += 1
            let n = "\(getpid())-\(count)"
            names[key] = n
            return n
        }
    }

    /// Every window of the apps in the Dock, also hidden ones and those on other desktops (`seen`: on the screen now), and the tabs of the browsers asked for.
    static func look(tabsOf browsers: [String]) async -> [String: Any] {
        let apps = await MainActor.run { NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular && $0.bundleIdentifier != own }
            .map { (pid: $0.processIdentifier, name: $0.localizedName ?? "", id: $0.bundleIdentifier ?? "", front: $0.isActive) } }
        let byPid = Dictionary(apps.map { ($0.pid, $0) }, uniquingKeysWith: { a, _ in a })
        let list = CGWindowListCopyWindowInfo([.optionAll, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        let windows: [[String: Any]] = list.compactMap { w in
            guard (w[kCGWindowLayer as String] as? Int) == 0, let pid = (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value, let app = byPid[pid], let id = w[kCGWindowNumber as String] as? Int else { return nil }
            let box = w[kCGWindowBounds as String] as? [String: Any] ?? [:], side = { (k: String) in (box[k] as? NSNumber)?.doubleValue ?? 0 }
            let seen = (w[kCGWindowIsOnscreen as String] as? Bool ?? false) && side("Width") > 120 && side("Height") > 80
            return ["id": id, "app": app.name, "bundle": app.id, "title": w[kCGWindowName as String] as? String ?? "", "seen": seen]
        }
        var tabs = [[String: Any]](), asked = [String]()
        for browser in browsers.prefix(3) {
            guard let app = AppResolver.findRunning(browser), let known = byPid[app.pid], !asked.contains(known.id) else { continue }
            asked.append(known.id)
            for win in open(app.pid) ?? [] {
                guard let id = AXHelpers.windowID(of: win) else { continue }
                for t in self.tabs(win, by: webApps.contains(known.id) ? nil : Date().addingTimeInterval(notBrowser)) { tabs.append(["key": name(t), "window": Int(id), "app": known.name, "title": title(t), "active": active(t)]) }
            }
        }
        return ["windows": windows, "tabs": tabs, "asked": asked, "apps": apps.map { ["name": $0.name, "id": $0.id] }, "front": apps.first { $0.front }?.id ?? ""]
    }

    /// The tab or the window that has just been opened in a browser by an address (BrowserGo).
    static func made(pid: pid_t, window: Bool) -> [String: Any]? {
        guard let win = AXHelpers.mainWindowElement(pid: pid), let id = AXHelpers.windowID(of: win) else { return nil }
        let front = tabs(win).first(where: active).map(name)
        return window ? ["window": Int(id), "tab": front ?? ""] : front.map { ["tab": $0, "in": Int(id)] }
    }

    /// Closes these and says of each what became of it: closed, gone (it was already), unsaved, asks, or stays.
    static func close(windows: [Int], tabs keys: [String]) async -> [String: Any] {
        var said = [String: String]()
        for key in keys { said[key] = closeTab(key) }
        for id in windows { said[String(id)] = closeWindow(id) }
        return ["said": said]
    }

    /// Nothing is open in the app but these windows, nothing is unsaved and nothing plays: then it can be quit without a loss.
    static func only(pid: pid_t, _ windows: [Int]) -> Bool {
        guard let all = open(pid) else { return false }
        return all.allSatisfy { w in AXHelpers.windowID(of: w).map { windows.contains(Int($0)) } ?? false } && !SaveSheet.unsaved(pid: pid) && !Playing.sound(pid: pid)
    }

    private static func closeTab(_ key: String) -> String {
        guard let tab = lock.withLock({ names.first { $0.value == key }?.key.el }), let win = window(tab), tabs(win).contains(where: { CFEqual($0, tab) }) else { return "gone" }
        if !MediaWindow.sheets(of: win).isEmpty { return "asks" }
        let row = tabs(win).count // a browser may give the place of the closed tab to the next one: then it is the row that got shorter
        if let close = AXHelpers.actions(tab).first(where: { $0.hasPrefix("Name:") }) { guard AXUIElementPerformAction(tab, close as CFString) == .success else { return "stays" } } // Safari
        else if let button = AXHelpers.children(tab).first(where: { AXHelpers.str($0, kAXRoleAttribute) == kAXButtonRole }) { guard AXUIElementPerformAction(button, kAXPressAction as CFString) == .success else { return "stays" } }
        else { return "stays" }
        return over { let now = tabs(win); return now.count < row || !now.contains { CFEqual($0, tab) } } ? "closed" : MediaWindow.sheets(of: win).isEmpty ? "stays" : "asks"
    }

    private static func closeWindow(_ id: Int) -> String {
        guard let info = (CGWindowListCopyWindowInfo([.optionIncludingWindow], CGWindowID(id)) as? [[String: Any]])?.first, let pid = (info[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value,
              let win = open(pid)?.first(where: { AXHelpers.windowID(of: $0) == CGWindowID(id) }) else { return "gone" }
        if !MediaWindow.sheets(of: win).isEmpty || AXHelpers.bool(win, kAXModalAttribute) == true { return "asks" }
        guard let b = AXHelpers.attr(win, kAXCloseButtonAttribute), CFGetTypeID(b) == AXUIElementGetTypeID() else { return "stays" }
        let button = b as! AXUIElement
        if AXHelpers.bool(button, kAXEditedAttribute) == true { return "unsaved" }
        guard AXUIElementPerformAction(button, kAXPressAction as CFString) == .success else { return "stays" }
        return over { open(pid)?.contains { AXHelpers.windowID(of: $0) == CGWindowID(id) } == false } ? "closed" : MediaWindow.sheets(of: win).isEmpty ? "stays" : "asks"
    }

    /// Seen to be so within a second.
    private static func over(_ done: () -> Bool) -> Bool { for _ in 0..<30 { if done() { return true }; usleep(35_000) }; return false }

    private static func open(_ pid: pid_t) -> [AXUIElement]? {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.5)
        return (AXHelpers.attr(app, kAXWindowsAttribute) as? [AXUIElement])?.filter { AXHelpers.str($0, kAXRoleAttribute) == kAXWindowRole as String }
    }

    private static func window(_ tab: AXUIElement) -> AXUIElement? {
        guard let w = AXHelpers.attr(tab, kAXWindowAttribute), CFGetTypeID(w) == AXUIElementGetTypeID() else { return nil }
        return (w as! AXUIElement)
    }

    /// The tabs of a browser's window. Safari names its row of tabs, and also has a tab group around the page itself, which comes first in the
    /// window and holds no tab (27 Dec 2026: not one tab of Safari was ever known, so none was closed). The others have a group of tab buttons.
    /// `by`: when to stop looking. An app that is no browser may have a row of tabs too, near the top of its window; a map has thousands of things
    /// and no tab, and walking all of them took longer than anybody waits ("Close Maps." went to the AI after 1.5 s, 31 Dec 2026).
    private static func tabs(_ win: AXUIElement, by end: Date? = nil) -> [AXUIElement] {
        let isTab = { (el: AXUIElement) in AXHelpers.str(el, kAXIdentifierAttribute).hasPrefix("TabBarTab?") || AXHelpers.str(el, kAXSubroleAttribute) == "AXTabButton" }
        if let bar = find(win, 0, by: end, { AXHelpers.str($0, kAXIdentifierAttribute).hasPrefix("TabBar?") }) { return deep(bar, 0).filter(isTab) }
        guard let group = find(win, 0, by: end, { AXHelpers.str($0, kAXRoleAttribute) == kAXTabGroupRole as String && deep($0, 0).contains(where: isTab) }) else { return [] }
        return deep(group, 0).filter(isTab)
    }
    private static func deep(_ el: AXUIElement, _ n: Int) -> [AXUIElement] { n > 2 ? [] : AXHelpers.children(el).flatMap { [$0] + (AXHelpers.str($0, kAXRoleAttribute) == kAXGroupRole as String ? deep($0, n + 1) : []) } }
    private static func active(_ tab: AXUIElement) -> Bool { AXHelpers.str(tab, kAXIdentifierAttribute).contains("isActive=true") || (AXHelpers.attr(tab, kAXValueAttribute) as? NSNumber)?.intValue == 1 }
    private static func title(_ tab: AXUIElement) -> String { [kAXTitleAttribute, kAXDescriptionAttribute].map { AXHelpers.str(tab, $0) }.first { !$0.isEmpty } ?? "" }

    /// Not into pages: they are large, and hold no tabs of the browser.
    private static func find(_ el: AXUIElement, _ depth: Int, by end: Date? = nil, _ ok: (AXUIElement) -> Bool) -> AXUIElement? {
        if depth > 0, ok(el) { return el }
        guard depth < 8, end.map({ Date() < $0 }) ?? true, AXHelpers.str(el, kAXRoleAttribute) != "AXWebArea" else { return nil }
        for c in AXHelpers.children(el) { if let hit = find(c, depth + 1, by: end, ok) { return hit } }
        return nil
    }
}
