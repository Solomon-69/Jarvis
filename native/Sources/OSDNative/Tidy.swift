import AppKit
import ApplicationServices
import OSDNativeSupport

/// Puts the windows a task works in beside each other (WindowLayout), each in one step. Left alone: full screen, minimised and fixed
/// windows, question boxes, windows on another desktop, and any window the person has moved since it was placed.
enum Tidy {
    private static let near: CGFloat = 6, patience: Float = 0.25 // seconds for one answer of an app
    private struct Item { let app: String, pid: pid_t, win: AXUIElement, now: CGRect }

    /// `apps`: in the order the task came to them. `placed`: where each was put before. Returns what became of each: its frame, or why it was left.
    /// Beside everything else and never on the main thread: an app that is slow to answer (it is starting, or busy) keeps nobody waiting.
    static func run(apps: [String], placed: [String: [Double]]) async -> [String: Any] {
        let run = Task.detached(priority: .utility) { await arrange(apps: apps, placed: placed) }
        return await run.value
    }

    private static func arrange(apps: [String], placed: [String: [Double]]) async -> [String: Any] {
        var left = [String: String](), items = [Item]()
        for name in apps {
            guard let app = await MainActor.run(body: { AppResolver.findRunning(name) }) else { left[name] = "closed"; continue }
            let ax = AXUIElementCreateApplication(app.pid)
            AXUIElementSetMessagingTimeout(ax, patience)
            var any: CFTypeRef?
            if AXUIElementCopyAttributeValue(ax, kAXWindowsAttribute as CFString, &any) == .cannotComplete { left[name] = "slow"; continue }
            guard let win = AXHelpers.attr(ax, kAXMainWindowAttribute) ?? AXHelpers.attr(ax, kAXFocusedWindowAttribute), CFGetTypeID(win) == AXUIElementGetTypeID() else { left[name] = "none"; continue }
            let window = win as! AXUIElement
            AXUIElementSetMessagingTimeout(window, patience)
            guard let now = AXHelpers.frame(window), now.width > 1 else { left[name] = "none"; continue }
            if let why = unfit(window) { left[name] = why; continue }
            if let was = placed[name], was.count == 4, max(abs(was[0] - now.minX), abs(was[1] - now.minY), abs(was[2] - now.width), abs(was[3] - now.height)) > near { left[name] = "moved"; continue }
            items.append(Item(app: name, pid: app.pid, win: window, now: now))
        }
        var frames = [String: [Double]]()
        if let first = items.first {
            let area = await MainActor.run { Desk.visibleArea(near: first.now) }, places = WindowLayout.places(items.count, in: area, under: pillEnds(in: area))
            var got = zip(items, places).map { put($0.win, now: $0.now, at: $1, area: area) }
            // One that does not go so small (Notes, Maps): the one beside it gives way, instead of lying under it.
            if zip(got, places).contains(where: { $0.width > $1.width + 1 || $0.height > $1.height + 1 }) {
                let again = WindowLayout.places(items.count, in: area, under: pillEnds(in: area), least: zip(got, places).map { CGSize(width: $0.width > $1.width + 1 ? $0.width : 0, height: $0.height > $1.height + 1 ? $0.height : 0) })
                got = items.indices.map { put(items[$0].win, now: got[$0], at: again[$0], area: area) }
            }
            for (item, at) in zip(items, got) { frames[item.app] = [at.minX, at.minY, at.width, at.height].map(Double.init) }
            await show(items)
        }
        return ["placed": frames, "left": left]
    }

    /// An app that comes to the front brings all its windows, and the others of TextEdit once lay over the page beside it. So the windows of
    /// the task are raised above them, the one in front last. Not when the person has gone to another app meanwhile.
    private static func show(_ items: [Item]) async {
        let front = await MainActor.run { NSWorkspace.shared.frontmostApplication?.processIdentifier }
        guard items.count > 1, items.contains(where: { $0.pid == front }) else { return }
        for item in items.filter({ $0.pid != front }) + items.filter({ $0.pid == front }) { _ = AXUIElementPerformAction(item.win, kAXRaiseAction as CFString) }
    }

    private static func unfit(_ win: AXUIElement) -> String? {
        if AXHelpers.bool(win, "AXFullScreen") == true { return "full screen" }
        if AXHelpers.bool(win, kAXMinimizedAttribute) == true { return "minimised" }
        if AXHelpers.bool(win, kAXModalAttribute) == true || AXHelpers.str(win, kAXSubroleAttribute) != kAXStandardWindowSubrole as String { return "a box" }
        if UserDefaults(suiteName: "com.apple.WindowManager")?.bool(forKey: "GloballyEnabled") == true { return "stage manager" }
        var may = DarwinBoolean(false)
        AXUIElementIsAttributeSettable(win, kAXSizeAttribute as CFString, &may)
        return may.boolValue ? nil : "fixed"
    }

    private static func put(_ win: AXUIElement, now: CGRect, at place: CGRect, area: CGRect) -> CGRect {
        if abs(now.minX - place.minX) < 2, abs(now.minY - place.minY) < 2, abs(now.width - place.width) < 2, abs(now.height - place.height) < 2 { return now }
        // Size, place, size: a window near an edge refuses a size that would reach past the screen.
        if place.width < now.width || place.height < now.height { Desk.set(win, place.size) }
        Desk.set(win, place.origin)
        Desk.set(win, place.size)
        let got = AXHelpers.frame(win) ?? place
        guard abs(got.width - place.width) > near || abs(got.height - place.height) > near else { return got }
        Desk.set(win, WindowLayout.settle(got.size, in: place, area: area)) // it keeps a size of its own
        return AXHelpers.frame(win) ?? got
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
