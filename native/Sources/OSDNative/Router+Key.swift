import AppKit
import Foundation

// The "key" op: one key or chord, pressed `repeat` times (1-200) in one call. Repeated keys step
// video frames, list rows or pages; one call with a short gap per press keeps 30 presses under a
// second (each separate op costs a focus check and a window snapshot, about 0.13 s). The reply's
// "pressed" says how many were pressed; a helper before this field pressed once and said nothing.
extension Router {
    func keyOp(app: ResolvedApp, req: [String: Any]) throws -> [String: Any] {
        guard let key = req["key"] as? String, let text = KeyReadback(pid: app.pid, spec: key) else { return try pressOp(app: app, req: req) }
        if AppResolver.isElectron(pid: app.pid) || text.selectsAddress(pid: app.pid), (req["repeat"] as? NSNumber)?.intValue ?? 1 == 1, let done = try inputGate.shared({ text.direct() }) { return done }
        return text.check(try pressOp(app: app, req: req))
    }

    private func pressOp(app: ResolvedApp, req: [String: Any]) throws -> [String: Any] {
        guard let key = req["key"] as? String else {
            throw NativeError.invalidArgs("key requires key string")
        }
        let times = max(1, min(200, (req["repeat"] as? NSNumber)?.intValue ?? 1))
        if TabClose.means(key), let first = TabClose.closeCurrent(pid: app.pid) {
            guard first else { throw NativeError.failed("the tab did not close; nothing else was closed") }
            var closed = 1
            while closed < times, TabClose.closeCurrent(pid: app.pid) == true { closed += 1 }
            return ["pressed": closed, "route": "tab", "effect": "confirmed", "evidence": "closed the tab in front; the other tabs stay"]
        }
        let inactive = NSWorkspace.shared.frontmostApplication?.processIdentifier != app.pid
        if inactive && (AppResolver.isElectron(pid: app.pid) || KeyInput.needsBriefFocusForMenuShortcut(pid: app.pid, spec: key) || KeyInput.isDeleteChordOutsideText(pid: app.pid, spec: key)) {
            // One press per brief focus take: the caller presses the rest one by one.
            var out = try inputGate.exclusive { try ElectronFocus.keyWithBriefFocus(app: app, spec: key) }
            out["pressed"] = 1
            return out
        }
        return try inputGate.shared { try gestures.with(app.pid) {
            let prevFront = NSWorkspace.shared.frontmostApplication
            let beforeSnap = windowSnapshot(pid: app.pid)
            let lower = key.lowercased()
            if times == 1, inactive, (lower == "return" || lower == "enter"), TextInput.confirmSingleLine(pid: app.pid) {
                return ["pressed": 1]
            }
            // A named-key chord with an enabled menu item (Photos: cmd+BackSpace "Delete 1 Photo")
            // is chosen from the menu: posted to a background app the keys did nothing.
            if inactive, !AppResolver.isElectron(pid: app.pid), let title = KeyInput.pressMenuKey(pid: app.pid, spec: key) {
                for _ in 1..<times { usleep(150_000); _ = KeyInput.pressMenuKey(pid: app.pid, spec: key) }
                var out = handleFocusAfterInput(prev: prevFront, targetPID: app.pid, before: beforeSnap, waitMs: 300, allowNewPanel: true)
                out["pressed"] = times
                out["route"] = "menu"
                out["effect"] = "confirmed"
                out["evidence"] = "chose the menu item \"\(title)\""
                return out
            }
            PageKeys.reachPage(pid: app.pid, spec: lower)
            let finger = KeyInput.finger(pid: app.pid, spec: key)
            for i in 0..<times {
                if i > 0 { usleep(finger == nil ? 10_000 : KeyInput.liftUs) }
                try KeyInput.press(pid: app.pid, spec: key, heldUs: finger)
            }
            let hasCmd = lower.contains("super+") || lower.contains("cmd+") || lower.contains("command+")
            var out = handleFocusAfterInput(prev: prevFront, targetPID: app.pid, before: beforeSnap, waitMs: hasCmd ? 300 : 30, allowNewPanel: hasCmd)
            out["pressed"] = times
            return out
        } }
    }

    /// Different keys in a row, for an app in front (an editor's shortcuts); behind another app each goes the careful way above.
    func keysOp(app: ResolvedApp, req: [String: Any]) throws -> [String: Any] {
        guard let keys = req["keys"] as? [String], !keys.isEmpty else { throw NativeError.invalidArgs("keys requires a list of keys") }
        var window: CGWindowID? // looked up once for a run, and again after a key that may have opened another window
        var finger: useconds_t?
        for (i, key) in keys.prefix(200).enumerated() {
            guard NSWorkspace.shared.frontmostApplication?.processIdentifier == app.pid, !TabClose.means(key) else { _ = try keyOp(app: app, req: ["key": key]); continue }
            let opens = key.lowercased().contains(#/cmd|command|return|enter|escape/#)
            if keys.count <= 40 { finger = KeyInput.finger(pid: app.pid, spec: key) } // a long row is an editor's work, or a game that counts events
            if window == nil, !opens { window = AppResolver.mainWindow(pid: app.pid)?.id }
            try inputGate.shared { try gestures.with(app.pid) { try KeyInput.press(pid: app.pid, spec: key, paceUs: opens ? 8_000 : 2_000, heldUs: finger, windowID: opens ? nil : window) } }
            if opens { window = nil }
            if i + 1 < keys.count { usleep(finger != nil ? KeyInput.liftUs : opens ? 6_000 : 2_000) }
        }
        return ["pressed": keys.count]
    }
}
