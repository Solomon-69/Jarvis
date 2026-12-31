// A page that is seen being written: the file of an open window is replaced by longer and longer versions of itself, in the way (file coordination) that
// makes the app show the new one by itself. No key is pressed and nothing is copied. And the app's other windows go into the Dock, never away.
import AppKit
import ApplicationServices

enum GrowFile {
    private static let comes = 4000, takes = 1200, late = 500

    static func run(path: String, parts: [String], app: String, gap: Int) throws -> [String: Any] {
        let url = URL(fileURLWithPath: path), name = url.lastPathComponent, bare = url.deletingPathExtension().lastPathComponent
        var pid: pid_t?
        guard ElectronText.poll(for: comes, { pid = AppResolver.findRunning(app)?.pid; return pid.flatMap { window($0, name, bare) } != nil }), let pid else { throw NativeError.notFound("the page is not on the screen") }
        if typedInto(pid, name, bare) { throw NativeError.failed("somebody has typed into the page since") } // their words are never written over
        var away = aside(pid, name, bare)
        var slow = false
        for (i, part) in parts.enumerated() {
            if slow, i < parts.count - 1 { continue } // an app that shows a step late gets the whole page at once: four steps cost 4 to 7 s on a slow Mac (31 Dec 2026)
            let before = length(pid, name, bare), start = Date()
            var bad: NSError?, failed: Error?
            NSFileCoordinator().coordinate(writingItemAt: url, options: .forReplacing, error: &bad) { to in
                do { try Data(contentsOf: URL(fileURLWithPath: part)).write(to: to, options: .atomic) } catch { failed = error }
            }
            if let e = failed ?? bad { throw e }
            let shown = ElectronText.poll(for: i < parts.count - 1 ? late : takes, { length(pid, name, bare) != before })
            slow = slow || !shown
            let left = Double(gap) / 1000 - Date().timeIntervalSince(start)
            if left > 0 { Thread.sleep(forTimeInterval: left) }
        }
        away += aside(pid, name, bare) // pages of the last time come back a moment after the app has started
        return ["aside": away, "length": length(pid, name, bare), "slow": slow]
    }

    private static func windows(_ pid: pid_t) -> [AXUIElement] {
        let el = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(el, 0.5)
        return (AXHelpers.attr(el, kAXWindowsAttribute) as? [AXUIElement]) ?? []
    }
    private static func isIt(_ w: AXUIElement, _ name: String, _ bare: String) -> Bool { let t = AXHelpers.str(w, kAXTitleAttribute); return t == name || t == bare }
    private static func window(_ pid: pid_t, _ name: String, _ bare: String) -> AXUIElement? { windows(pid).first { isIt($0, name, bare) } }

    /// The dot in the close button: the window holds words the file does not have.
    private static func typedInto(_ pid: pid_t, _ name: String, _ bare: String) -> Bool {
        guard let w = window(pid, name, bare), let b = AXHelpers.attr(w, kAXCloseButtonAttribute), CFGetTypeID(b) == AXUIElementGetTypeID() else { return false }
        return AXHelpers.bool(b as! AXUIElement, kAXEditedAttribute) == true
    }

    /// Every other ordinary window of the app goes into the Dock.
    private static func aside(_ pid: pid_t, _ name: String, _ bare: String) -> Int {
        windows(pid).filter { !isIt($0, name, bare) && AXHelpers.str($0, kAXSubroleAttribute) == kAXStandardWindowSubrole as String && AXHelpers.bool($0, kAXMinimizedAttribute) != true }
            .filter { AXUIElementSetAttributeValue($0, kAXMinimizedAttribute as CFString, kCFBooleanTrue) == .success }.count
    }

    private static func length(_ pid: pid_t, _ name: String, _ bare: String) -> Int {
        guard let w = window(pid, name, bare), let box = area(w) else { return -1 }
        return AXHelpers.attr(box, kAXNumberOfCharactersAttribute) as? Int ?? -1
    }
    private static func area(_ el: AXUIElement, depth: Int = 0) -> AXUIElement? {
        if AXHelpers.str(el, kAXRoleAttribute) == kAXTextAreaRole as String { return el }
        guard depth < 6, let kids = AXHelpers.attr(el, kAXChildrenAttribute) as? [AXUIElement] else { return nil }
        for k in kids { if let hit = area(k, depth: depth + 1) { return hit } }
        return nil
    }
}
