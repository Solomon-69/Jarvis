// A switch in Control Center, flipped as a person does it: open, press, look, close. The answer is the state macOS shows afterwards.
// Never used for what protects the Mac; the caller names the few switches it may press (src/agent/native-tools/mac-desktops.js).
import AppKit
import ApplicationServices

enum ControlCentre {
    private static func every(_ e: AXUIElement, _ depth: Int, _ yes: (AXUIElement) -> Bool) -> [AXUIElement] {
        (yes(e) ? [e] : []) + (depth > 0 ? AXHelpers.children(e).flatMap { every($0, depth - 1, yes) } : [])
    }
    private static func find(_ e: AXUIElement, _ depth: Int, _ yes: (AXUIElement) -> Bool) -> AXUIElement? {
        if yes(e) { return e }
        guard depth > 0 else { return nil }
        for c in AXHelpers.children(e) { if let got = find(c, depth - 1, yes) { return got } }
        return nil
    }
    private static func app(_ id: String) -> AXUIElement? {
        NSRunningApplication.runningApplications(withBundleIdentifier: id).first.map { AXUIElementCreateApplication($0.processIdentifier) }
    }
    private static func id(_ e: AXUIElement) -> String { AXHelpers.str(e, kAXIdentifierAttribute) }
    private static func panel() -> AXUIElement? { app("com.apple.controlcenter").flatMap { (AXHelpers.attr($0, kAXWindowsAttribute) as? [AXUIElement])?.first } }
    private static func on(_ e: AXUIElement) -> Bool { (AXHelpers.attr(e, kAXValueAttribute) as? NSNumber)?.boolValue ?? false }
    private static func until<T>(_ ms: Int, _ get: () -> T?) async -> T? {
        for _ in 0..<max(1, ms / 25) { if let v = get() { return v }; try? await Task.sleep(nanoseconds: 25_000_000) }
        return get()
    }

    /// `want` nil: only looks. macOS 27 keeps the icon in MenuBarAgent, older ones in Control Center itself.
    static func flip(_ part: String, want: Bool?) async throws -> [String: Any] {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        // One icon per desktop and screen; only that of the desktop shown now opens the panel, and it is the last one.
        let icons = ["com.apple.MenuBarAgent", "com.apple.controlcenter"].compactMap { app($0) }.flatMap { every($0, 8) { id($0) == "com.apple.menuextra.controlcenter" } }
        guard !icons.isEmpty else { throw NativeError.notFound("no Control Center in the menu bar") }
        func theBox() -> AXUIElement? { panel().flatMap { find($0, 6) { id($0).hasPrefix(part) } } }
        var box = theBox(), pressed: AXUIElement?
        for icon in icons.reversed() where box == nil {
            AXUIElementPerformAction(icon, kAXPressAction as CFString)
            pressed = icon
            box = await until(900, theBox)
        }
        defer { if let pressed, panel() != nil { AXUIElementPerformAction(pressed, kAXPressAction as CFString) } }
        guard let box else { throw NativeError.notFound("Control Center does not show that switch") }
        let before = on(box)
        if let want, want != before {
            guard AXUIElementPerformAction(box, kAXPressAction as CFString) == .success else { throw NativeError.failed("the switch did not take the press") }
            guard await until(1500, { on(box) == want ? true : nil }) != nil else { throw NativeError.failed("the switch did not change") }
        }
        return ["was": before, "on": on(box)]
    }
}
