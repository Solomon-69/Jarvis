// The icons at the right of the menu bar: which are there, what stands in the menu or panel under one, and a press on one of its lines.
// An icon is pressed as a person presses it; the menu is read from macOS, never from a picture.
import AppKit
import ApplicationServices
import OSDNativeSupport

enum MenuBarIcons {
    struct Icon { let app: NSRunningApplication; let item: AXUIElement; let words: String; var more: [AXUIElement] = []; var at: CGRect? = nil }

    private static func words(_ e: AXUIElement) -> String { // the icon's own
        [kAXTitleAttribute, kAXDescriptionAttribute, kAXHelpAttribute].map { AXHelpers.str(e, $0) }.first { !$0.isEmpty } ?? ""
    }

    private static func first(_ e: AXUIElement, _ depth: Int, _ role: Set<String>) -> AXUIElement? {
        if role.contains(AXHelpers.str(e, kAXRoleAttribute)) { return e }
        guard depth > 0 else { return nil }
        for c in AXHelpers.children(e) { if let got = first(c, depth - 1, role) { return got } }
        return nil
    }

    /// macOS 27 keeps every icon in MenuBarAgent: one group each, at the same place in the bar of every desktop; one of those
    /// groups holds the button, another the app it belongs to. Older systems keep them in the apps.
    static func all() -> [Icon] {
        let agent = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.MenuBarAgent").first
        var buttons: [Int: [AXUIElement]] = [:], owners: [Int: NSRunningApplication] = [:]
        if let agent {
            for bar in AXHelpers.attr(AXUIElementCreateApplication(agent.processIdentifier), kAXWindowsAttribute) as? [AXUIElement] ?? [] {
                for group in AXHelpers.children(bar) where AXHelpers.str(group, kAXRoleAttribute) == kAXGroupRole as String {
                    guard let x = AXHelpers.frame(group).map({ Int($0.minX) }) else { continue }
                    for e in AXHelpers.children(group) where AXHelpers.str(e, kAXRoleAttribute) == kAXApplicationRole as String {
                        var pid: pid_t = 0
                        if AXUIElementGetPid(e, &pid) == .success { owners[x] = NSRunningApplication(processIdentifier: pid) }
                        // Its real process stands behind the name when macOS answers for it.
                        if owners[x] == agent { let n = AXHelpers.str(e, kAXTitleAttribute); owners[x] = NSWorkspace.shared.runningApplications.first { $0.localizedName == n } }
                    }
                    if let b = first(group, 3, ["AXButton", "AXMenuBarItem"]) { buttons[x, default: []].insert(b, at: 0) }
                }
            }
        }
        let there = buttons.compactMap { x, b in (owners[x] ?? agent).map { Icon(app: $0, item: b[0], words: words(b[0]), more: b, at: b.compactMap { AXHelpers.frame($0) }.first { $0.minX > 200 && $0.width > 8 }) } }
        if !there.isEmpty { return there }
        return NSWorkspace.shared.runningApplications.flatMap { app -> [Icon] in
            let ax = AXUIElementCreateApplication(app.processIdentifier)
            AXUIElementSetMessagingTimeout(ax, 0.25) // one frozen app must not hold the others up
            guard let bar = AXHelpers.attr(ax, "AXExtrasMenuBar"), CFGetTypeID(bar) == AXUIElementGetTypeID() else { return [] }
            return AXHelpers.children(bar as! AXUIElement).map { Icon(app: app, item: $0, words: words($0)) }
        }
    }
    private static func title(_ i: Icon) -> String { i.app.bundleIdentifier == "com.apple.MenuBarAgent" ? i.words : i.app.localizedName ?? i.words }

    static func list() throws -> [String: Any] {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        return ["icons": all().map { ["app": title($0), "words": $0.words] }]
    }

    private static func find(_ name: String) throws -> Icon {
        let icons = all(), low = name.lowercased().trimmingCharacters(in: .whitespaces)
        let by = { (i: Icon) in title(i).lowercased() }
        guard let hit = icons.first(where: { by($0) == low }) ?? icons.first(where: { $0.words.lowercased() == low })
            ?? icons.first(where: { by($0).contains(low) }) ?? icons.first(where: { $0.words.lowercased().contains(low) }) else {
            throw NativeError.notFound("no icon \"\(name)\" in the menu bar; there are: \(Array(Set(icons.map(title))).filter { !$0.isEmpty }.sorted().joined(separator: ", "))")
        }
        return hit
    }

    private static let switches: Set<String> = ["com.aboudjem.Sleepless.debug", "com.aboudjem.Sleepless"]
    private static let roles: Set<String> = ["AXMenuItem", "AXButton", "AXCheckBox", "AXSwitch", "AXRadioButton", "AXPopUpButton", "AXMenuButton", "AXSlider", "AXTextField", "AXStaticText", "AXLink", "AXDisclosureTriangle"]
    private static func rows(_ e: AXUIElement, _ depth: Int = 14) -> [AXUIElement] {
        let role = AXHelpers.str(e, kAXRoleAttribute), own = roles.contains(role) ? [e] : []
        return own + (depth > 0 ? AXHelpers.children(e).flatMap { rows($0, depth - 1) } : [])
    }
    /// Windows on the screen now, menus and panels too: number -> frame, for the processes that may own the menu.
    private static func windows(_ pids: Set<pid_t>) -> [Int: CGRect] {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return all.reduce(into: [:]) { out, w in
            guard let pid = w[kCGWindowOwnerPID as String] as? pid_t, pids.contains(pid), let n = w[kCGWindowNumber as String] as? Int,
                  let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b), r.width > 60, r.height > 40 else { return }
            out[n] = r
        }
    }
    /// The menu or panel that came up since `before`: what lies at its middle, up to the whole of it.
    private static func opened(_ pids: Set<pid_t>, before: [Int: CGRect]) -> AXUIElement? {
        guard let new = windows(pids).first(where: { before[$0.key] == nil })?.value else { return nil }
        for (dx, dy) in [(0.5, 0.5), (0.5, 0.25), (0.3, 0.75), (0.5, 0.08)] {
            var hit: AXUIElement?
            guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(new.minX + new.width * dx), Float(new.minY + new.height * dy), &hit) == .success, var e = hit else { continue }
            var pid: pid_t = 0
            guard AXUIElementGetPid(e, &pid) == .success, pids.contains(pid) else { continue }
            while !["AXMenu", "AXWindow", "AXPopover"].contains(AXHelpers.str(e, kAXRoleAttribute)), let up = AXHelpers.attr(e, kAXParentAttribute), CFGetTypeID(up) == AXUIElementGetTypeID() { e = up as! AXUIElement }
            if ["AXMenu", "AXWindow", "AXPopover"].contains(AXHelpers.str(e, kAXRoleAttribute)), !AXHelpers.children(e).isEmpty { return e }
        }
        return nil
    }
    private static func label(_ e: AXUIElement) -> String {
        let t = [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute, kAXHelpAttribute].map { AXHelpers.str(e, $0) }.first { !$0.isEmpty } ?? ""
        return t.replacingOccurrences(of: "\n", with: " ")
    }
    private static func mark(_ e: AXUIElement) -> String {
        let role = AXHelpers.str(e, kAXRoleAttribute)
        if role == "AXMenuItem" { return AXHelpers.str(e, "AXMenuItemMarkChar").isEmpty ? "" : " (on)" }
        if ["AXCheckBox", "AXSwitch", "AXRadioButton"].contains(role) { return (AXHelpers.attr(e, kAXValueAttribute) as? NSNumber)?.boolValue == true ? " (on)" : " (off)" }
        return ""
    }
    private static func reading(_ panel: AXUIElement) -> [String] {
        rows(panel).map { label($0) + mark($0) }.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
    }

    /// Where the icon can be clicked; one hidden behind the arrow of a full menu bar is brought out first.
    private static func place(_ icon: Icon) async -> CGPoint? {
        let seen = { () -> CGPoint? in
            guard let r = all().first(where: { $0.app == icon.app && $0.words == icon.words })?.at, r.minX > 200, r.width > 8 else { return nil }
            return CGPoint(x: r.midX, y: r.midY)
        }
        guard let agent = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.MenuBarAgent").first else { return seen() }
        let bars = AXHelpers.attr(AXUIElementCreateApplication(agent.processIdentifier), kAXWindowsAttribute) as? [AXUIElement] ?? []
        let arrows = bars.flatMap { AXHelpers.children($0) }.filter { AXHelpers.str($0, kAXIdentifierAttribute) == "menu-bar-overflow-indicator" }
        guard let arrow = arrows.last, let edge = AXHelpers.frame(arrow), let at = seen(), at.x < edge.maxX else { return seen() }
        AXUIElementPerformAction(arrow, kAXPressAction as CFString)
        try? await Task.sleep(nanoseconds: 500_000_000)
        return seen()
    }
    private static func rightClick(_ p: CGPoint) async {
        let was = CGEvent(source: nil)?.location
        for type in [CGEventType.rightMouseDown, .rightMouseUp] {
            CGEvent(mouseEventSource: CGEventSource(stateID: .hidSystemState), mouseType: type, mouseCursorPosition: p, mouseButton: .right)?.post(tap: .cghidEventTap)
            try? await Task.sleep(nanoseconds: 40_000_000)
        }
        if let was { CGWarpMouseCursorPosition(was) }
    }

    /// Opens the icon's menu and reads it; with `choose` ("Settings", or "Theme > Dark") presses that line. `keep` leaves it open.
    static func use(_ name: String, choose: String?, want: Bool? = nil, keep: Bool) async throws -> [String: Any] {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        let icon = try find(name), ax = AXUIElementCreateApplication(icon.app.processIdentifier)
        let pids = Set([icon.app.processIdentifier] + ["com.apple.controlcenter", "com.apple.MenuBarAgent", "com.apple.notificationcenterui"].compactMap { NSRunningApplication.runningApplications(withBundleIdentifier: $0).first?.processIdentifier })
        let before = windows(pids)
        // The app's own item first, then the button of the desktop shown now; the last way is a click where the icon is.
        var ways = (AXHelpers.attr(ax, "AXExtrasMenuBar").flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? AXHelpers.children($0 as! AXUIElement) : nil } ?? [])
        if ways.count > 1 { ways = ways.filter { words($0) == icon.words } }
        var panel: AXUIElement?, tried: [String] = []
        for way in ways + icon.more where panel == nil {
            AXUIElementSetMessagingTimeout(way, 0.4) // an icon that opens a menu answers only when the menu closes
            if switches.contains(icon.app.bundleIdentifier ?? "") || icon.words == "Awayke" { continue }
            let r = AXUIElementPerformAction(way, kAXPressAction as CFString)
            tried.append("\(AXHelpers.str(way, kAXRoleAttribute)) \(r.rawValue)")
            guard r == .success || r == .cannotComplete else { continue }
            for _ in 0..<24 { panel = opened(pids, before: before); if panel != nil { break }; try? await Task.sleep(nanoseconds: 25_000_000) }
        }
        if panel == nil, let at = await place(icon) {
            await rightClick(at)
            tried.append("right click")
            for _ in 0..<40 { panel = opened(pids, before: before); if panel != nil { break }; try? await Task.sleep(nanoseconds: 25_000_000) }
        }
        guard let panel else { throw NativeError.failed("the menu of \(title(icon)) did not open (\(tried.joined(separator: ", ")); at \(icon.at.map { "\(Int($0.minX))" } ?? "?"))") }
        try? await Task.sleep(nanoseconds: 120_000_000)
        let shown = reading(panel)
        guard let choose else {
            if !keep { try? Desk.systemKey(code: 53, mods: []) }
            return ["app": title(icon), "items": shown]
        }
        var level = panel, chosen: [String] = []
        for want in choose.components(separatedBy: ">").map({ $0.trimmingCharacters(in: .whitespaces) }) {
            let here = rows(level).filter { AXHelpers.str($0, kAXRoleAttribute) != "AXStaticText" }
            guard let at = MenuPick.index(of: want, in: here.map(label)) else {
                try? Desk.systemKey(code: 53, mods: [])
                throw NativeError.notFound("no single line \"\(want)\" there; it shows: \(shown.prefix(60).joined(separator: " | "))")
            }
            let hit = here[at]
            chosen.append(label(hit))
            guard AXHelpers.bool(hit, kAXEnabledAttribute) != false else { try? Desk.systemKey(code: 53, mods: []); throw NativeError.failed("\(chosen.last ?? want) is switched off now") }
            level = hit
        }
        let was = mark(level)
        if let want, was == (want ? " (on)" : " (off)") || (!want && was.isEmpty) {
            try? Desk.systemKey(code: 53, mods: [])
            return ["app": title(icon), "chose": chosen.joined(separator: " > "), "already": true, "was": was, "now": was, "items": shown]
        }
        AXUIElementSetMessagingTimeout(level, 1.0)
        let r = AXUIElementPerformAction(level, kAXPressAction as CFString)
        guard r == .success || r == .cannotComplete else { throw NativeError.failed("\(chosen.joined(separator: " > ")) did not take the press") }
        try? await Task.sleep(nanoseconds: 150_000_000)
        return ["app": title(icon), "chose": chosen.joined(separator: " > "), "was": was, "now": mark(level), "items": shown]
    }
}
