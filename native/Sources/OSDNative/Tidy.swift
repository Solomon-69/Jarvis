import AppKit
import ApplicationServices
import OSDNativeSupport

/// Puts the window a task works in large, or two that work together beside each other (WindowLayout), each in one step. Left alone: full
/// screen, minimised and fixed windows, question boxes, windows on another desktop, and any window the person has moved since it was placed.
enum Tidy {
    private static let near: CGFloat = 6, patience: Float = 0.25 // seconds for one answer of an app
    private static let fresh: TimeInterval = 20
    private struct Item { let app: String, bundle: String, pid: pid_t, win: AXUIElement, now: CGRect; var fixed = false }

    /// `apps`: the ones to be seen, from left to right; `newest`: the one the task works in now. `placed`: where each was put before.
    /// Returns what became of each: its frame, or why it was left; `alone` when they do not fit beside each other and only the newest was placed. `force`: the person asked for both, so they may overlap.
    /// Beside everything else and never on the main thread: an app that is slow to answer (it is starting, or busy) keeps nobody waiting.
    static func run(apps: [String], placed: [String: [Double]], newest: String?, force: Bool = false) async -> [String: Any] {
        let run = Task.detached(priority: .utility) { await arrange(apps: apps, placed: placed, newest: newest, force: force) }
        return await run.value
    }

    private static func arrange(apps: [String], placed: [String: [Double]], newest: String?, force: Bool = false) async -> [String: Any] {
        var left = [String: String](), items = [Item](), young = [String]()
        for name in apps {
            guard let app = await MainActor.run(body: { AppResolver.findRunning(name) }) else { left[name] = "closed"; continue }
            if let began = app.runningApp.launchDate, Date().timeIntervalSince(began) < fresh { young.append(name) }
            let ax = AXUIElementCreateApplication(app.pid)
            AXUIElementSetMessagingTimeout(ax, patience)
            var any: CFTypeRef?
            if AXUIElementCopyAttributeValue(ax, kAXWindowsAttribute as CFString, &any) == .cannotComplete { left[name] = "slow"; continue }
            guard let win = AXHelpers.attr(ax, kAXMainWindowAttribute) ?? AXHelpers.attr(ax, kAXFocusedWindowAttribute), CFGetTypeID(win) == AXUIElementGetTypeID() else { left[name] = "none"; continue }
            let window = win as! AXUIElement
            AXUIElementSetMessagingTimeout(window, patience)
            guard let now = AXHelpers.frame(window), now.width > 1 else { left[name] = "none"; continue }
            let why = unfit(window)
            if let why, !(force && why == "fixed") { left[name] = why; continue } // asked for by name, a window of a fixed size is at least put beside the other
            if let was = placed[name], was.count == 4, max(abs(was[0] - now.minX), abs(was[1] - now.minY), abs(was[2] - now.width), abs(was[3] - now.height)) > near { left[name] = "moved"; continue }
            items.append(Item(app: name, bundle: app.bundleID, pid: app.pid, win: window, now: now, fixed: why != nil))
        }
        var frames = [String: [Double]](), alone = false, overlap = false
        if let first = items.first(where: { $0.app == newest }) ?? items.last {
            let area = await MainActor.run { Desk.visibleArea(near: first.now) }, under = pillEnds(in: area)
            // Beside each other only where both keep a width in which they are easy to use. What an app needs is known from the last time.
            for _ in 0..<2 {
                let room = WindowLayout.fits(items.map { LeastSizes.width($0.bundle) }, in: area)
                if !room, !force { items = [first]; alone = true }
                overlap = !room && force
                let places = WindowLayout.beside(fixed: items.map { $0.fixed ? $0.now.size : nil }, WindowLayout.places(items.count, in: area, under: under, least: items.map { LeastSizes.width($0.bundle) }))
                var same = true
                for (item, place) in zip(items, places) {
                    let got = put(item, at: place, area: area)
                    frames[item.app] = [got.minX, got.minY, got.width, got.height].map(Double.init)
                    if got.width > place.width + 1, items.count > 1 { same = false }
                }
                if same || items.count < 2 { break } // an app seen for the first time that wants more: once more, and known from now on
            }
            frames = frames.filter { name, _ in items.contains { $0.app == name } }
            await show(items, force: force)
        }
        return ["placed": frames, "left": left, "alone": alone, "overlap": overlap, "young": young]
    }

    /// An app that comes to the front brings all its windows, and the others of TextEdit once lay over the page beside it. So the windows of
    /// the task are raised above them, the one in front last. Not when the person has gone to another app meanwhile.
    private static func show(_ items: [Item], force: Bool) async {
        let front = await MainActor.run { NSWorkspace.shared.frontmostApplication?.processIdentifier }
        guard items.count > 1, force || items.contains(where: { $0.pid == front }) else { return }
        for item in items.filter({ $0.pid != front }) + items.filter({ $0.pid == front }) { _ = AXUIElementPerformAction(item.win, kAXRaiseAction as CFString) }
    }

    private static func unfit(_ win: AXUIElement) -> String? {
        if AXHelpers.bool(win, "AXFullScreen") == true { return "full screen" }
        if AXHelpers.bool(win, kAXMinimizedAttribute) == true { return "minimised" }
        if AXHelpers.bool(win, kAXModalAttribute) == true || AXHelpers.str(win, kAXSubroleAttribute) != kAXStandardWindowSubrole as String || AXHelpers.str(win, kAXIdentifierAttribute).hasSuffix("-panel") { return "a box" }
        if UserDefaults(suiteName: "com.apple.WindowManager")?.bool(forKey: "GloballyEnabled") == true { return "stage manager" }
        var may = DarwinBoolean(false)
        AXUIElementIsAttributeSettable(win, kAXSizeAttribute as CFString, &may)
        return may.boolValue ? nil : "fixed"
    }

    private static func put(_ item: Item, at place: CGRect, area: CGRect) -> CGRect {
        let win = item.win, now = AXHelpers.frame(win) ?? item.now
        let there = { (r: CGRect) in abs(r.minX - place.minX) < 2 && abs(r.minY - place.minY) < 2 && abs(r.width - place.width) < 2 && abs(r.height - place.height) < 2 }
        if there(now) { return now }
        return Desk.still(item.pid) {
            if item.fixed { Desk.set(win, place.origin); return AXHelpers.frame(win) ?? now }
            // One move: its size and its place, in the order that shows nothing in between.
            if WindowLayout.sizeFirst(from: now, to: place) { Desk.set(win, place.size); Desk.set(win, place.origin) } else { Desk.set(win, place.origin); Desk.set(win, place.size) }
            var got = AXHelpers.frame(win) ?? place
            if there(got) { LeastSizes.learn(item.bundle, asked: place.width, got: got.width); return got }
            // Near an edge a size that reached past the screen was cut short: asked for again now that the window is in its place.
            if got.width < place.width - near || got.height < place.height - near { Desk.set(win, place.size); got = AXHelpers.frame(win) ?? got }
            LeastSizes.learn(item.bundle, asked: place.width, got: got.width)
            if abs(got.width - place.width) > near || abs(got.height - place.height) > near { Desk.set(win, WindowLayout.settle(got.size, in: place, area: area)) } // it keeps a size of its own
            return AXHelpers.frame(win) ?? got
        }
    }

    /// How far down the pill at the orb reaches, when the orb is at the top of this screen; its room is kept free also while it is not shown.
    private static func pillEnds(in area: CGRect) -> CGFloat? {
        let list = CGWindowListCopyWindowInfo([.optionAll, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        let own = Set(NSRunningApplication.runningApplications(withBundleIdentifier: "com.solomon.macpilot").map(\.processIdentifier))
        for w in list {
            guard let pid = w[kCGWindowOwnerPID as String] as? pid_t, own.contains(pid), let b = w[kCGWindowBounds as String] as? [String: Any], let r = CGRect(dictionaryRepresentation: b as CFDictionary) else { continue }
            let s = r.width / 460 // OrbPod's panel, 460 by 90, at the size chosen for the bar
            guard s > 0.5, s < 2.5, abs(r.height - 90 * s) < 2 else { continue }
            let ends = r.minY + (12 + 32) * s
            return ends < area.minY + 160 && r.maxX > area.minX && r.minX < area.maxX ? ends.rounded(.up) : nil
        }
        return nil
    }
}
