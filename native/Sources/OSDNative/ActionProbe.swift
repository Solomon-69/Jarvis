import AppKit
import ApplicationServices

/// `probe`: what an input would reach, read just before it is sent, for the fixed rules (src/rules/). With a target
/// (an element index or [x, y]) the element there; without one (a key) the focused element and the window's default
/// button, which Return presses. Reads only.
enum ActionProbe {
    static func describe(pid: pid_t, element: AXUIElement?) -> [String: Any] {
        var out: [String: Any] = [:]
        let app = AXUIElementCreateApplication(pid)
        let window = element.flatMap { ui($0, kAXWindowAttribute) } ?? ui(app, kAXFocusedWindowAttribute) ?? ui(app, kAXMainWindowAttribute)
        if let element {
            out["role"] = AXHelpers.str(element, kAXRoleAttribute)
            out["subrole"] = AXHelpers.str(element, kAXSubroleAttribute)
            out["labels"] = labels(element)
        }
        if let window {
            out["window"] = AXHelpers.str(window, kAXTitleAttribute)
            out["window_subrole"] = AXHelpers.str(window, kAXSubroleAttribute)
            if let d = ui(window, kAXDefaultButtonAttribute) { out["default_button"] = labels(d).first ?? "" }
        }
        // The words of the sheet or dialog the element sits in ("This can't be undone").
        if let box = element.flatMap(dialog) ?? window.flatMap({ isDialog($0) ? $0 : sheet($0) }) {
            out["dialog"] = String(texts(box).joined(separator: " ").prefix(1200))
            if out["default_button"] == nil, let d = ui(box, kAXDefaultButtonAttribute) { out["default_button"] = labels(d).first ?? "" }
        }
        return out
    }

    static func focused(pid: pid_t) -> AXUIElement? { ui(AXUIElementCreateApplication(pid), kAXFocusedUIElementAttribute) }

    static func hit(pid: pid_t, at global: CGPoint) -> AXUIElement? {
        var out: AXUIElement?
        guard AXUIElementCopyElementAtPosition(AXUIElementCreateApplication(pid), Float(global.x), Float(global.y), &out) == .success else { return nil }
        return out
    }

    /// The element's own words, then those of its first child text and its parents while they are buttons, links or cells
    /// (a web button answers the hit test with its inner text).
    private static func labels(_ el: AXUIElement) -> [String] {
        var out = own(el)
        for c in AXHelpers.children(el).prefix(6) { out += own(c) }
        var cur = el
        for _ in 0..<3 {
            guard let p = ui(cur, kAXParentAttribute) else { break }
            let role = AXHelpers.str(p, kAXRoleAttribute)
            guard ["AXButton", "AXLink", "AXMenuItem", "AXCheckBox", "AXPopUpButton", "AXMenuButton", "AXGroup", "AXRow", "AXCell"].contains(role) else { break }
            if role != "AXGroup" { out += own(p) }
            cur = p
        }
        var seen = Set<String>()
        return out.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty && $0.count <= 200 && seen.insert($0).inserted }
    }

    private static func own(_ el: AXUIElement) -> [String] {
        var out = [AXHelpers.str(el, kAXTitleAttribute), AXHelpers.str(el, kAXDescriptionAttribute)]
        let role = AXHelpers.str(el, kAXRoleAttribute)
        if role == "AXStaticText" || role == "AXButton" { out.append(AXHelpers.str(el, kAXValueAttribute)) }
        if let t = ui(el, kAXTitleUIElementAttribute) { out.append(AXHelpers.str(t, kAXValueAttribute)) }
        return out
    }

    private static func isDialog(_ el: AXUIElement) -> Bool {
        let role = AXHelpers.str(el, kAXRoleAttribute), sub = AXHelpers.str(el, kAXSubroleAttribute)
        return role == "AXSheet" || sub == "AXDialog" || sub == "AXSystemDialog" || sub == "AXApplicationDialog" || sub == "AXApplicationAlertDialog" || sub == "AXApplicationAlert"
    }

    private static func dialog(_ el: AXUIElement) -> AXUIElement? {
        var cur: AXUIElement? = el
        for _ in 0..<20 { guard let c = cur else { return nil }; if isDialog(c) { return c }; cur = ui(c, kAXParentAttribute) }
        return nil
    }

    private static func sheet(_ window: AXUIElement) -> AXUIElement? { AXHelpers.children(window).first { isDialog($0) } }

    private static func texts(_ box: AXUIElement) -> [String] {
        var out: [String] = [], queue = [box], n = 0
        while !queue.isEmpty, n < 120 {
            let e = queue.removeFirst(); n += 1
            if AXHelpers.str(e, kAXRoleAttribute) == "AXStaticText" { out.append(AXHelpers.str(e, kAXValueAttribute)) }
            queue += AXHelpers.children(e)
        }
        return out.filter { !$0.isEmpty }
    }

    private static func ui(_ el: AXUIElement, _ key: String) -> AXUIElement? {
        guard let v = AXHelpers.attr(el, key), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
        return (v as! AXUIElement)
    }
}

extension Router {
    func probeOp(_ req: [String: Any]) async throws -> [String: Any] {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        // Never launches or shows anything: an app that is not running has nothing to reach.
        guard let q = req["app"] as? String, let app = AppResolver.findRunning(q) else { return [:] }
        var out: [String: Any]
        if let idx = try resolveIndex(req["target"], pid: app.pid, reqCaptureId: req["capture_id"] as? String) {
            guard let el = axStore.element(pid: app.pid, index: idx) else { throw NativeError.notFound("element index \(idx) not in last ax snapshot") }
            out = ActionProbe.describe(pid: app.pid, element: el)
        } else if let pt = pointVal(req["target"]) {
            let (win, size) = try windowAndSize(app, req)
            let sx = size.width > 0 ? win.frame.width / size.width : 1, sy = size.height > 0 ? win.frame.height / size.height : 1
            let at = CGPoint(x: win.frame.minX + pt.x * sx, y: win.frame.minY + pt.y * sy)
            out = ActionProbe.describe(pid: app.pid, element: ActionProbe.hit(pid: app.pid, at: at))
        } else {
            out = ActionProbe.describe(pid: app.pid, element: ActionProbe.focused(pid: app.pid))
        }
        out["bundle_id"] = app.bundleID
        return out
    }
}

/// `popups`: the macOS questions open now, whichever app caused them: permission prompts and alerts
/// (UserNotificationCenter), "downloaded from the internet" and other Gatekeeper windows (CoreServicesUIAgent), the
/// accessibility prompt. Password windows are named only, never read further. Reads only; nothing is launched.
enum SystemPopups {
    static let hosts = ["com.apple.UserNotificationCenter", "com.apple.coreservices.uiagent", "com.apple.accessibility.universalAccessAuthWarn"]
    static let passwords = ["com.apple.SecurityAgent", "com.apple.LocalAuthentication.UIAgent"]

    static func list() -> [[String: Any]] {
        let onScreen = Set(((CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []).compactMap { $0[kCGWindowOwnerPID as String] as? Int })
        var out: [[String: Any]] = []
        for app in NSWorkspace.shared.runningApplications {
            guard let id = app.bundleIdentifier, onScreen.contains(Int(app.processIdentifier)) else { continue }
            if passwords.contains(id) { out.append(["app": id, "password": true]); continue }
            guard hosts.contains(id) else { continue }
            let windows = AXHelpers.attr(AXUIElementCreateApplication(app.processIdentifier), kAXWindowsAttribute) as? [AXUIElement] ?? []
            for w in windows {
                var texts: [String] = [], buttons: [String] = [], queue = [w], n = 0
                while !queue.isEmpty, n < 200 {
                    let e = queue.removeFirst(); n += 1
                    let role = AXHelpers.str(e, kAXRoleAttribute)
                    if role == "AXStaticText" { texts.append(AXHelpers.str(e, kAXValueAttribute)) }
                    if role == "AXButton" { let t = AXHelpers.str(e, kAXTitleAttribute); if !t.isEmpty { buttons.append(t) } }
                    queue += AXHelpers.children(e)
                }
                if !buttons.isEmpty { out.append(["app": id, "text": String(texts.filter { !$0.isEmpty }.joined(separator: " ").prefix(600)), "buttons": buttons]) }
            }
        }
        return out
    }
}
