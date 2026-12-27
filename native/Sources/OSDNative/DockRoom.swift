import AppKit
import ApplicationServices
import OSDNativeSupport

/// No window ends behind the Dock. A window placed while the Dock was hidden, or while it was lower (it shrinks when many apps are open), stood behind
/// it once it came back (26 Dec 2026: 85 points, and 5). So the windows Jarvis placed follow the Dock, and an app that is placed gets its other
/// windows lifted too. One that the person moved since, and one that ends above the Dock, stays as it is.
enum DockRoom {
    private struct Put { let pid: pid_t, win: AXUIElement; var frame: CGRect, area: CGRect }
    private static let near: CGFloat = 6, most = 24
    private static let lock = NSLock()
    nonisolated(unsafe) private static var puts = [Put]()
    nonisolated(unsafe) private static var folder: (win: AXUIElement, title: String)?

    static func placed(_ win: AXUIElement, pid: pid_t, frame: CGRect, area: CGRect) {
        lock.withLock { puts = (puts.filter { !CFEqual($0.win, win) } + [Put(pid: pid, win: win, frame: frame, area: area)]).suffix(most) }
    }

    /// Lifts the windows of an app that end behind the Dock. Returns how many.
    @discardableResult static func lift(pid: pid_t, area: CGRect, but: AXUIElement? = nil) -> Int {
        (windows(pid) ?? []).filter { w in but.map { !CFEqual($0, w) } ?? true }.reduce(0) { n, win in
            guard let now = AXHelpers.frame(win), mostlyHere(now, area), let want = WindowLayout.above(now, area: area) else { return n }
            return n + (put(win, pid: pid, at: want, area: area) ? 1 : 0)
        }
    }

    /// A window of this screen, not one that lies mostly on a display below, or that the person has pushed down out of the way.
    private static func mostlyHere(_ now: CGRect, _ area: CGRect) -> Bool {
        area.contains(CGPoint(x: now.midX, y: now.minY + 1)) && now.intersection(area).height >= now.height / 3
    }

    /// Follows the Dock from now on: macOS tells when the free part of the screen changes. It then gives some windows an old size of its own (Safari, 27 Dec
    /// 2026: from a third of the screen to all of it), a moment later than it tells. So it is looked at three times.
    static func watch() {
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { _ in
            Task.detached(priority: .utility) { for wait in [0, 500, 900] { try? await Task.sleep(nanoseconds: UInt64(wait) * 1_000_000); await follow() } }
        }
        let timer = DispatchSource.makeTimerSource(queue: .global(qos: .utility))
        timer.schedule(deadline: .now() + 8, repeating: 8, leeway: .seconds(3))
        timer.setEventHandler { Task.detached(priority: .utility) { await letGo() } }
        timer.resume()
        eye = timer
    }
    nonisolated(unsafe) private static var eye: DispatchSourceTimer?

    private static func same(_ a: CGRect, _ b: CGRect) -> Bool { max(abs(a.minX - b.minX), abs(a.minY - b.minY), abs(a.width - b.width), abs(a.height - b.height)) <= near }

    /// A window that has changed while the Dock did not was moved by the person: it is theirs from then on.
    private static func letGo() async {
        for p in lock.withLock({ puts }) {
            guard let now = AXHelpers.frame(p.win) else { forget(p.win); continue }
            if !same(now, p.frame), await MainActor.run(body: { Desk.visibleArea(near: now) }) == p.area { forget(p.win) }
        }
    }

    static func follow() async {
        let dragged = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .leftMouseDragged) < 11 // since letGo looked last
        for p in lock.withLock({ puts }) {
            guard let now = AXHelpers.frame(p.win) else { forget(p.win); continue }
            if !same(now, p.frame), dragged { forget(p.win); continue }
            let area = await MainActor.run { Desk.visibleArea(near: p.frame) }, base = same(now, p.frame) ? now : p.frame
            let want = area == p.area ? base : WindowLayout.follow(base, was: p.area, area: area) ?? base
            if !same(now, want) || abs(now.maxY - want.maxY) > 0.5 { guard put(p.win, pid: p.pid, at: want, area: area) else { continue } }
            if let got = AXHelpers.frame(p.win) { placed(p.win, pid: p.pid, frame: got, area: area) }
        }
    }

    /// Shows a folder. The window Jarvis opened for the folder before closes, so that a task that goes through ten folders leaves one window and not ten.
    static func show(folder path: String) async -> [String: Any] {
        guard let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first else { return ["error": "the Finder is not open"] }
        let pid = finder.processIdentifier, before = windows(pid)
        guard NSWorkspace.shared.open(URL(fileURLWithPath: path, isDirectory: true)) else { return ["error": "the folder did not open"] }
        guard let before else { return ["opened": true] } // the Finder did not say what was open: nothing of it is taken for Jarvis's own
        var new: AXUIElement?
        for _ in 0..<20 where new == nil { try? await Task.sleep(nanoseconds: 60_000_000); new = windows(pid)?.first { w in !before.contains { CFEqual($0, w) } } }
        guard let win = new else { return ["opened": false] } // it was open already
        let title = AXHelpers.str(win, kAXTitleAttribute), old = lock.withLock { let o = folder; folder = (win, title); return o }
        if let old, AXHelpers.str(old.win, kAXTitleAttribute) == old.title, let b = AXHelpers.attr(old.win, kAXCloseButtonAttribute), CFGetTypeID(b) == AXUIElementGetTypeID() { // the person has not gone elsewhere in it
            _ = AXUIElementPerformAction(b as! AXUIElement, kAXPressAction as CFString)
        }
        if let now = AXHelpers.frame(win) { let area = await MainActor.run { Desk.visibleArea(near: now) }; lift(pid: pid, area: area) }
        return ["opened": true, "window": AXHelpers.windowID(of: win).map { Int($0) } ?? 0]
    }

    private static func forget(_ win: AXUIElement) { lock.withLock { puts.removeAll { CFEqual($0.win, win) } } }

    private static func windows(_ pid: pid_t) -> [AXUIElement]? {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.25)
        guard let all = AXHelpers.attr(app, kAXWindowsAttribute) as? [AXUIElement] else { return nil }
        return all.filter {
            AXHelpers.str($0, kAXSubroleAttribute) == kAXStandardWindowSubrole as String && AXHelpers.bool($0, kAXMinimizedAttribute) != true && AXHelpers.bool($0, "AXFullScreen") != true
        }
    }

    private static func put(_ win: AXUIElement, pid: pid_t, at want: CGRect, area: CGRect) -> Bool {
        Desk.still(pid) {
            guard let now = AXHelpers.frame(win) else { return false }
            if WindowLayout.sizeFirst(from: now, to: want) { Desk.set(win, want.size); Desk.set(win, want.origin) } else { Desk.set(win, want.origin); Desk.set(win, want.size) }
            guard let got = AXHelpers.frame(win) else { return false }
            if got.maxY > area.maxY + 0.5 { Desk.set(win, CGPoint(x: got.minX, y: max(area.minY, area.maxY - got.height))) } // it keeps its size: moved up instead
            return true
        }
    }
}
