import AppKit
import ApplicationServices
import Foundation
import OSDNativeSupport

/// An app's menu bar without opening a menu: every command with its shortcut, and one command pressed by its path
/// ("File", "Export To", "PDF…"). Nothing shows on the screen and the app may stay behind.
enum AppMenus {
    private static let most = 900
    private static let starting = 15.0, patience = 4.0 // seconds
    // Menus that hold what the person did or has, not what the app can do: their items are never listed.
    private static let personal = try? NSRegularExpression(
        pattern: "^(open recent|recent.*|recently.*|history|bookmarks|favou?rites|services|share|window|people|profiles|accounts?|ouvrir l.élément récent|historique|signets|partager|fenêtre)$", options: .caseInsensitive)

    private static func bar(_ pid: pid_t) throws -> AXUIElement {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 1.0)
        // An app that has only just been opened gets its menus a moment later (Notes, 27 Dec 2026: "File > New Note" failed).
        let one = NSRunningApplication(processIdentifier: pid), young = one?.launchDate.map { -$0.timeIntervalSinceNow < starting } ?? false
        let until = Date().addingTimeInterval(young || one?.isFinishedLaunching == false ? patience : 0)
        while true {
            if let bar = AXHelpers.attr(app, kAXMenuBarAttribute) { return bar as! AXUIElement }
            guard Date() < until else { throw NativeError.notFound("no menu bar") }
            usleep(60_000)
        }
    }

    private static func items(of el: AXUIElement) -> [AXUIElement] {
        AXHelpers.children(el).first { AXHelpers.str($0, kAXRoleAttribute) == "AXMenu" }.map(AXHelpers.children) ?? []
    }

    static func list(pid: pid_t) -> [[String: Any]] {
        guard let bar = try? bar(pid) else { return [] }
        var out: [[String: Any]] = []
        for top in AXHelpers.children(bar).dropFirst() { // the first is the Apple menu
            walk(top, path: [], depth: 0, out: &out)
        }
        return out
    }

    private static func walk(_ el: AXUIElement, path: [String], depth: Int, out: inout [[String: Any]]) {
        let title = AXHelpers.str(el, kAXTitleAttribute).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty, out.count < most else { return }
        let here = path + [title]
        if let personal, personal.firstMatch(in: title, range: NSRange(title.startIndex..., in: title)) != nil {
            out.append(["path": here, "holds": true])
            return
        }
        let kids = depth < 3 ? items(of: el) : []
        if kids.isEmpty {
            if depth == 0 { return }
            var row: [String: Any] = ["path": here]
            if let key = shortcut(el) { row["key"] = key }
            if AXHelpers.bool(el, kAXEnabledAttribute) == false { row["off"] = true }
            out.append(row)
            return
        }
        for kid in kids { walk(kid, path: here, depth: depth + 1, out: &out) }
    }

    /// "cmd+shift+e", in the words a key step takes, or nil.
    private static func shortcut(_ el: AXUIElement) -> String? {
        let char = AXHelpers.str(el, "AXMenuItemCmdChar")
        let vk = (AXHelpers.attr(el, "AXMenuItemCmdVirtualKey") as? NSNumber)?.intValue
        let named: [Int: String] = [36: "return", 48: "tab", 49: "space", 51: "backspace", 53: "escape", 117: "delete", 115: "home", 119: "end", 116: "pageup",
                                    121: "pagedown", 123: "left", 124: "right", 125: "down", 126: "up", 122: "f1", 120: "f2", 99: "f3", 118: "f4", 96: "f5", 97: "f6", 98: "f7", 100: "f8"]
        let key = vk.flatMap { named[$0] } ?? (char.unicodeScalars.first.map { $0.value > 32 && $0.value < 0xF700 && $0.value != 127 } == true ? char.lowercased() : "")
        guard !key.isEmpty else { return nil }
        let mod = (AXHelpers.attr(el, "AXMenuItemCmdModifiers") as? NSNumber)?.intValue ?? 0
        var parts: [String] = []
        if mod & 8 == 0 { parts.append("cmd") }
        if mod & 4 != 0 { parts.append("ctrl") }
        if mod & 2 != 0 { parts.append("alt") }
        if mod & 1 != 0 { parts.append("shift") }
        return (parts + [key]).joined(separator: "+")
    }

    /// The Apple menu without the commands that act at once: "Restart" beside "Restart…" restarts the Mac with no question.
    private static func asking(_ items: [AXUIElement]) -> [AXUIElement] {
        let titles = Set(items.map { AXHelpers.str($0, kAXTitleAttribute) })
        return items.filter { !titles.contains(AXHelpers.str($0, kAXTitleAttribute) + "…") }
    }

    /// Presses the command `path` names. A title is matched as MenuPick does, so nothing is pressed on a guess.
    static func press(pid: pid_t, path: [String]) throws -> [String: Any] {
        let whole = AXHelpers.children(try bar(pid))
        var level = Array(whole.dropFirst()), path = path
        var shown: [String] = []
        // One name of the menu bar itself: that menu is opened, to be seen, and nothing in it is pressed.
        if path.count == 1 {
            let isApple = ["apple", "\u{F8FF}", "\u{1F34E}"].contains(path[0].lowercased())
            if let top = isApple ? whole.first : level.first(where: { AXHelpers.str($0, kAXTitleAttribute).localizedCaseInsensitiveCompare(path[0]) == .orderedSame }) {
                AXUIElementSetMessagingTimeout(top, 0.3) // it answers only when the menu closes again
                let r = AXUIElementPerformAction(top, kAXPressAction as CFString)
                guard r == .success || r == .cannotComplete else { throw NativeError.failed("the menu did not open") }
                let name = isApple ? "Apple" : AXHelpers.str(top, kAXTitleAttribute)
                return ["chose": name, "opened": true, "items": items(of: top).map { AXHelpers.str($0, kAXTitleAttribute) }.filter { !$0.isEmpty }]
            }
        }
        if path.count > 1, let first = whole.first, ["apple", "\u{F8FF}", "\u{1F34E}"].contains(path[0].lowercased()) {
            level = asking(items(of: first)); path.removeFirst(); shown = ["Apple"]
        }
        for (i, want) in path.enumerated() {
            let titles = level.map { AXHelpers.str($0, kAXTitleAttribute) }
            guard let at = MenuPick.index(of: want, in: titles) else {
                // Another language: the standard command is found by the shortcut it has everywhere, when exactly one command carries it.
                if i == 0, shown.isEmpty, let key = StandardMenu.shortcut(for: path) {
                    let same = level.flatMap { top in items(of: top).map { (top, $0) } }.filter { items(of: $0.1).isEmpty && shortcut($0.1) == key }
                    if same.count == 1, AXHelpers.bool(same[0].1, kAXEnabledAttribute) != false {
                        let name = AXHelpers.str(same[0].0, kAXTitleAttribute) + " > " + AXHelpers.str(same[0].1, kAXTitleAttribute)
                        guard AXUIElementPerformAction(same[0].1, kAXPressAction as CFString) == .success else { throw NativeError.failed("\(name) did not accept a press") }
                        return ["chose": name]
                    }
                }
                let there = titles.filter { !$0.isEmpty }.prefix(40).joined(separator: " | ")
                throw NativeError.notFound("no single menu item \"\(want)\" in \(shown.isEmpty ? "the menu bar" : shown.joined(separator: " > ")); it holds: \(there)")
            }
            let el = level[at]
            shown.append(titles[at])
            if i == path.count - 1 {
                if AXHelpers.bool(el, kAXEnabledAttribute) == false {
                    throw NativeError.failed("the menu command \(shown.joined(separator: " > ")) is switched off now: select what it works on, or bring the app to the front first; nothing was pressed")
                }
                guard items(of: el).isEmpty else {
                    throw NativeError.invalidArgs("\(shown.joined(separator: " > ")) is a menu of its own: name one of \(items(of: el).map { AXHelpers.str($0, kAXTitleAttribute) }.filter { !$0.isEmpty }.prefix(40).joined(separator: " | "))")
                }
                guard AXUIElementPerformAction(el, kAXPressAction as CFString) == .success else { throw NativeError.failed("\(shown.joined(separator: " > ")) did not accept a press") }
                return ["chose": shown.joined(separator: " > ")]
            }
            level = items(of: el)
        }
        return [:]
    }
}
