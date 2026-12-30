// Desktops and Mission Control: opened, read and pressed as a person does it, and each answer says what is then really there. macOS 27 keeps
// Mission Control in its process WindowManager (a group "mc.display" with the row of desktops and the button "Add Desktop").
import AppKit
import ApplicationServices

enum Spaces {
    private typealias Connection = @convention(c) () -> Int32
    private typealias Active = @convention(c) (Int32) -> UInt64
    private typealias Displays = @convention(c) (Int32) -> Unmanaged<CFArray>?
    private typealias Send = @convention(c) (CFString, Int32) -> Int32
    private static func call<T>(_ name: String, _: T.Type) -> T? { dlsym(UnsafeMutableRawPointer(bitPattern: -2), name).map { unsafeBitCast($0, to: T.self) } }
    private static let me = call("CGSMainConnectionID", Connection.self)?() ?? 0
    /// The desktop shown now, and all of them from left to right.
    private static func active() -> UInt64 { call("CGSGetActiveSpace", Active.self)?(me) ?? 0 }
    private static func all() -> [UInt64] {
        let list = call("CGSCopyManagedDisplaySpaces", Displays.self)?(me)?.takeRetainedValue() as? [[String: Any]] ?? []
        let row = list.map { ($0["Spaces"] as? [[String: Any]] ?? []).compactMap { ($0["id64"] as? NSNumber)?.uint64Value } }
        return row.first { $0.contains(active()) } ?? row.first ?? []
    }
    /// Is the desktop shown now one that an app in full screen has to itself (type 4)?
    static var fullScreenNow: Bool {
        let list = call("CGSCopyManagedDisplaySpaces", Displays.self)?(me)?.takeRetainedValue() as? [[String: Any]] ?? [], now = active()
        return list.contains { ($0["Spaces"] as? [[String: Any]] ?? []).contains { ($0["id64"] as? NSNumber)?.uint64Value == now && ($0["type"] as? NSNumber)?.intValue == 4 } }
    }
    private static func send(_ what: String) { _ = call("CoreDockSendNotification", Send.self)?("com.apple.\(what).awake" as CFString, 0) }

    private static func overview() -> AXUIElement? {
        guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.WindowManager").first else { return nil }
        return AXHelpers.children(AXUIElementCreateApplication(app.processIdentifier)).first { id($0) == "mc.display" }
    }
    private static func id(_ e: AXUIElement) -> String { AXHelpers.str(e, kAXIdentifierAttribute) }
    private static func bar(_ mc: AXUIElement) -> [AXUIElement] { AXHelpers.children(mc).first { id($0) == "mc.spaces" }.map(AXHelpers.children) ?? [] }
    private static func until(_ ms: Int, _ done: () -> Bool) async -> Bool {
        for _ in 0..<max(1, ms / 20) { if done() { return true }; try? await Task.sleep(nanoseconds: 20_000_000) }
        return done()
    }
    private static func open() async throws -> AXUIElement {
        if overview() == nil { send("expose") }
        guard await until(1500, { overview().map { !bar($0).isEmpty } ?? false }), let mc = overview() else { throw NativeError.failed("Mission Control did not open") }
        return mc
    }
    private static func close() async { if overview() != nil { send("expose"); _ = await until(1000) { overview() == nil } } }

    /// What is on the screen now: whose window (the bundle, as names are in the person's language), its layer and its place.
    private static func onScreen() -> [(app: String, layer: Int, frame: CGRect)] {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
        var names: [pid_t: String] = [:]
        return list.compactMap { w in
            guard let pid = (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value, let layer = (w[kCGWindowLayer as String] as? NSNumber)?.intValue,
                  let frame = (w[kCGWindowBounds as String] as? NSDictionary).flatMap({ CGRect(dictionaryRepresentation: $0) }) else { return nil }
            let app = names[pid] ?? NSRunningApplication(processIdentifier: pid)?.bundleIdentifier ?? ""
            names[pid] = app
            return (app, layer, frame)
        }
    }
    /// Is a view of the window manager over the screen (all windows, those of one app, or the desktop alone)?
    private static func viewOpen() -> Bool { onScreen().contains { $0.app == "com.apple.WindowManager" && $0.layer > 0 } }
    /// Does the desktop lie free? macOS pushes the windows to the edges, where a strip of each stays.
    private static func desktopFree() -> Bool {
        let screens = NSScreen.screens.map(\.frame), top = screens.first?.maxY ?? 0
        let places = screens.map { CGRect(x: $0.minX, y: top - $0.maxY, width: $0.width, height: $0.height) }
        return !onScreen().contains { w in
            guard w.layer == 0, w.frame.width > 60, w.frame.height > 60 else { return false }
            let seen = places.map { $0.intersection(w.frame) }.filter { !$0.isNull }.map { $0.width * $0.height }.reduce(0, +)
            return seen > 0.15 * w.frame.width * w.frame.height
        }
    }
    /// Are the control centre, Spotlight or the notifications open? The key of each opens and closes it, so it is looked at before and after.
    static func shows(_ what: String) throws -> Bool {
        switch what {
        case "control centre": return onScreen().contains { $0.app == "com.apple.controlcenter" && $0.layer > 25 && $0.frame.height > 300 && $0.frame.width > 250 }
        case "spotlight": return onScreen().contains { ["com.apple.campo", "com.apple.Spotlight"].contains($0.app) && $0.layer > 0 && $0.frame.height > 40 }
        case "notifications": // its window is always there; open, it has buttons of its own beside the notes
            guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.notificationcenterui").first else { return false }
            func own(_ e: AXUIElement, _ deep: Int) -> Bool {
                if AXHelpers.str(e, kAXRoleAttribute) == kAXButtonRole { return true }
                if deep > 7 || AXHelpers.str(e, kAXSubroleAttribute).hasPrefix("AXNotificationCenter") { return false }
                return AXHelpers.children(e).contains { own($0, deep + 1) }
            }
            return AXHelpers.children(AXUIElementCreateApplication(app.processIdentifier)).contains { AXHelpers.str($0, kAXRoleAttribute) == kAXWindowRole && own($0, 0) }
        default: throw NativeError.invalidArgs("unknown: \(what)")
        }
    }

    static func run(_ what: String) async throws -> [String: Any] {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        switch what {
        case "show":
            let mc = try await open()
            return ["windows": AXHelpers.children(mc).filter { id($0).contains(".space.") }.count, "desktops": all().count]
        case "desktop":
            await close()
            if desktopFree() { return ["was": true] }
            send("showdesktop")
            guard await until(2000, desktopFree) else { throw NativeError.failed("the windows still cover the desktop") }
            return ["was": false]
        case "desktop_off":
            guard viewOpen() else { return ["was": false] }
            send(overview() == nil ? "showdesktop" : "expose")
            guard await until(2000, { !viewOpen() }) else { throw NativeError.failed("the windows did not come back") }
            return ["was": true]
        case "app_windows":
            await close()
            if desktopFree(), viewOpen() { send("showdesktop"); _ = await until(1000) { !viewOpen() } }
            if viewOpen() { return [:] }
            send("expose.front")
            guard await until(2000, viewOpen) else { throw NativeError.failed("the windows of this app did not show") }
            return [:]
        case "hide":
            await close()
            if viewOpen() { send(desktopFree() ? "showdesktop" : "expose.front"); _ = await until(1500) { !viewOpen() } }
            return ["desktops": all().count]
        case "add":
            let was = all().count, mc = try await open()
            guard let add = bar(mc).first(where: { id($0) == "mc.spaces.add" }) else { await close(); throw NativeError.notFound("Mission Control offers no new desktop") }
            _ = AXUIElementPerformAction(add, kAXPressAction as CFString)
            let more = await until(1500) { all().count > was }
            await close()
            guard more else { throw NativeError.failed("no desktop was added") }
            return ["desktops": all().count]
        case "remove": // the last plain desktop; its windows go to another one
            let was = all().count, mc = try await open()
            let list = bar(mc).first { id($0) == "mc.spaces.list" }.map(AXHelpers.children) ?? []
            func offers(_ e: AXUIElement) -> Bool { var v: CFArray?; AXUIElementCopyActionNames(e, &v); return (v as? [String] ?? []).contains("AXRemoveDesktop") }
            let plain = list.filter(offers)
            guard plain.count > 1, let last = plain.last else { await close(); throw NativeError.notFound("there is only one desktop") }
            _ = AXUIElementPerformAction(last, "AXRemoveDesktop" as CFString)
            let fewer = await until(1500) { all().count < was }
            await close()
            guard fewer else { throw NativeError.failed("the desktop stayed") }
            return ["desktops": all().count]
        case "next", "previous":
            let row = all(), was = active(), to = (row.firstIndex(of: was) ?? 0) + (what == "next" ? 1 : -1)
            guard row.count > 1 else { throw NativeError.notFound("there is only one desktop") }
            guard row.indices.contains(to) else { throw NativeError.notFound(what == "next" ? "this is the last desktop" : "this is the first desktop") }
            try Desk.systemKey(code: what == "next" ? 124 : 123, mods: ["ctrl"])
            if !(await until(500) { active() == row[to] }) { // the shortcut is off on this Mac: through Mission Control
                let mc = try await open()
                let list = bar(mc).first { id($0) == "mc.spaces.list" }.map(AXHelpers.children) ?? []
                guard list.indices.contains(to) else { await close(); throw NativeError.failed("Mission Control does not show that desktop") }
                _ = AXUIElementPerformAction(list[to], kAXPressAction as CFString)
            }
            guard await until(1500, { active() == row[to] }) else { throw NativeError.failed("the desktop did not change") }
            // macOS (or another app coming to the front) can pull it straight back: the answer says what is there after that.
            let back = await until(450) { active() != row[to] }
            if back { throw NativeError.failed("the desktop changed, but another app coming to the front pulled it straight back to desktop \((row.firstIndex(of: active()) ?? 0) + 1)") }
            return ["desktop": to + 1, "desktops": row.count]
        default: throw NativeError.invalidArgs("unknown: \(what)")
        }
    }

    /// The menu of an app's icon in the Dock, opened as a right click does; returns its words.
    static func dockMenu(_ name: String) async throws -> [String: Any] {
        guard let dock = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.dock").first else { throw NativeError.notFound("no Dock") }
        let icons = AXHelpers.children(AXUIElementCreateApplication(dock.processIdentifier)).flatMap(AXHelpers.children)
        guard let icon = icons.first(where: { AXHelpers.str($0, kAXTitleAttribute).localizedCaseInsensitiveCompare(name) == .orderedSame }) else { throw NativeError.notFound("\(name) is not in the Dock") }
        func items() -> [String] {
            let menus = AXHelpers.children(icon) + [shownByDockHelper()].compactMap { $0 }
            return menus.flatMap(AXHelpers.children).map { AXHelpers.str($0, kAXTitleAttribute) }.filter { !$0.isEmpty }
        }
        _ = AXUIElementPerformAction(icon, kAXShowMenuAction as CFString)
        if !(await until(700) { !items().isEmpty }) { // another menu was open and took it: that one is closed first
            try Desk.systemKey(code: 53, mods: [])
            try? await Task.sleep(nanoseconds: 150_000_000)
            _ = AXUIElementPerformAction(icon, kAXShowMenuAction as CFString)
        }
        guard await until(1200, { !items().isEmpty }) else { throw NativeError.failed("the menu did not open") }
        return ["items": items()]
    }

    /// macOS 27 shows the menu of a Dock icon from a program of its own, which only tells of it at the place where it is.
    private static func shownByDockHelper() -> AXUIElement? {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
        guard let w = list.first(where: { $0[kCGWindowOwnerName as String] as? String == "DockHelper" && ($0[kCGWindowLayer as String] as? Int ?? 0) > 90 }),
              let b = (w[kCGWindowBounds as String] as? NSDictionary).flatMap({ CGRect(dictionaryRepresentation: $0) }) else { return nil }
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(b.midX), Float(b.midY), &hit) == .success, var e = hit else { return nil }
        while AXHelpers.str(e, kAXRoleAttribute) != kAXMenuRole {
            var up: CFTypeRef?
            guard AXUIElementCopyAttributeValue(e, kAXParentAttribute as CFString, &up) == .success, let up else { return nil }
            e = up as! AXUIElement
        }
        return e
    }

    /// Presses the close button of an app's windows with this title. Asks nothing of the person: Accessibility is enough.
    static func closeWindows(_ app: String, title: String) -> [String: Any] {
        let pids = NSWorkspace.shared.runningApplications.filter { $0.localizedName == app }.map(\.processIdentifier)
        var closed = 0
        for pid in pids {
            var all: CFTypeRef?
            guard AXUIElementCopyAttributeValue(AXUIElementCreateApplication(pid), kAXWindowsAttribute as CFString, &all) == .success, let windows = all as? [AXUIElement] else { continue }
            for w in windows where AXHelpers.str(w, kAXTitleAttribute) == title {
                var button: CFTypeRef?
                guard AXUIElementCopyAttributeValue(w, kAXCloseButtonAttribute as CFString, &button) == .success, let button else { continue }
                if AXUIElementPerformAction(button as! AXUIElement, kAXPressAction as CFString) == .success { closed += 1 }
            }
        }
        return ["closed": closed]
    }

    /// Whose windows are on the screen now, as "name#number": what is new after an action is what it opened.
    static func owners() -> [String: Any] {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
        return ["windows": list.map { "\($0[kCGWindowOwnerName as String] as? String ?? "")#\($0[kCGWindowNumber as String] as? Int ?? 0)" }]
    }
}
