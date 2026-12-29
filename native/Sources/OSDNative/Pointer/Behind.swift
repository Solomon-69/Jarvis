import AppKit

/// A click in an app that is not in front must not bring its window up over the one the user works in: AppKit orders a window of an inactive
/// app to the front with the press, though the app itself stays behind, and the user's next click then lands in it (29 Dec 2026: 48 of 50 lost).
/// So the app is told for the length of the click that it is active; where its window came up all the same, the user's goes back on top at once.
enum Behind {
    static func work(pid: pid_t, windowID: CGWindowID, _ job: () throws -> Void) rethrows {
        guard let front = NSWorkspace.shared.frontmostApplication?.processIdentifier, front != pid, let theirs = top(of: front), above(theirs, windowID) else { return try job() }
        let told = SkyLight.postActivation(pid: pid, windowID: windowID, active: true)
        if told { usleep(30_000) }
        defer {
            if told { SkyLight.postActivation(pid: pid, windowID: windowID, active: false) }
            putBack(theirs, of: front, over: windowID)
        }
        try job()
    }

    /// Looks for a moment whether the order of the two changed, and puts it right. Not when the user went to another app meanwhile.
    private static func putBack(_ theirs: CGWindowID, of front: pid_t, over other: CGWindowID) {
        for _ in 0..<6 {
            usleep(10_000)
            guard !above(theirs, other) else { continue }
            guard NSWorkspace.shared.frontmostApplication?.processIdentifier == front else { return }
            let all = AXHelpers.attr(AXUIElementCreateApplication(front), kAXWindowsAttribute) as? [AXUIElement] ?? []
            if let win = all.first(where: { AXHelpers.windowID(of: $0) == theirs }) { _ = AXUIElementPerformAction(win, kAXRaiseAction as CFString) }
            return
        }
    }

    private static func order() -> [(id: CGWindowID, pid: pid_t)] {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return all.filter { ($0[kCGWindowLayer as String] as? Int) == 0 }.compactMap { w in
            guard let id = w[kCGWindowNumber as String] as? CGWindowID, let pid = w[kCGWindowOwnerPID as String] as? pid_t else { return nil }
            return (id, pid)
        }
    }
    private static func top(of pid: pid_t) -> CGWindowID? { order().first { $0.pid == pid }?.id }
    static func above(_ a: CGWindowID, _ b: CGWindowID) -> Bool { above(a, b, in: order().map(\.id)) }
    static func above(_ a: CGWindowID, _ b: CGWindowID, in ids: [CGWindowID]) -> Bool {
        guard let x = ids.firstIndex(of: a) else { return false }
        return ids.firstIndex(of: b).map { x < $0 } ?? true
    }
}
