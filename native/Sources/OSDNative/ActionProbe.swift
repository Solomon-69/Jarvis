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
            let words = labels(element)
            out["labels"] = words
            let title = window.flatMap { AXHelpers.str($0, kAXTitleAttribute) } ?? ""
            if words.contains(where: signsIn) || signInPage(title), let s = site(element) { out["site"] = s }
            // A text with nothing in it yet: a new note may be written into, one with words may not (rules/judge.js).
            if out["role"] as? String == "AXTextArea", let n = AXHelpers.attr(element, kAXNumberOfCharactersAttribute) as? Int {
                out["empty"] = n == 0
                out["starts"] = String(AXHelpers.str(element, kAXValueAttribute).prefix(120)) // the first line of a note is its title
            }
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

    /// Words of a button that signs in ("Continue with Google"): only for these the site is looked up, so other presses stay quick.
    private static func signsIn(_ words: String) -> Bool {
        words.count < 90 && words.range(of: #"(?i)\b(?:with|using|via|avec|con|as|en tant que|como)\b"#, options: .regularExpression) != nil
    }

    /// A page that is there to sign in ("Hallmark: choose an account", "Sign in - Google Accounts"): what is pressed on it signs in too (logins.js).
    private static func signInPage(_ title: String) -> Bool {
        title.range(of: #"(?i)\bchoose an account\b|\bchoisi(?:r|ssez) un compte\b|\belige una cuenta\b|\bkonto ausw|^\s*(?:sign|log) ?in\b"#, options: .regularExpression) != nil
    }

    /// The site of the page the element is on, as the browser itself knows it: of the outermost page, not of a frame inside it.
    private static func site(_ element: AXUIElement) -> String? {
        var at: AXUIElement? = element, found: String?
        for _ in 0..<80 {
            guard let el = at else { break }
            if AXHelpers.str(el, kAXRoleAttribute) == "AXWebArea", let url = AXHelpers.attr(el, "AXURL") as? URL, let host = url.host { found = url.port.map { "\(host):\($0)" } ?? host }
            at = ui(el, kAXParentAttribute)
        }
        return found?.lowercased().replacingOccurrences(of: "^www\\.", with: "", options: .regularExpression)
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
        out["front"] = NSWorkspace.shared.frontmostApplication?.processIdentifier == app.pid
        return out
    }
}

extension ActionProbe {
    /// `subject`: what the next command is about, for the card that asks the person: the names of the selected items, or who a message
    /// goes to and its first words. Reads only; a password field is never read.
    static func subject(pid: pid_t) -> [String: Any] {
        guard let start = focused(pid: pid) ?? ui(AXUIElementCreateApplication(pid), kAXFocusedWindowAttribute) else { return [:] }
        var out: [String: Any] = [:], cur: AXUIElement? = start
        for _ in 0..<8 {
            guard let el = cur else { break }
            let picked = [kAXSelectedRowsAttribute, kAXSelectedChildrenAttribute, kAXSelectedCellsAttribute].lazy.compactMap { AXHelpers.attr(el, $0) as? [AXUIElement] }.first { !$0.isEmpty }
            if let picked {
                out["selected"] = picked.prefix(6).map(name).filter { !$0.isEmpty }
                out["count"] = picked.count
                return out
            }
            cur = ui(el, kAXParentAttribute)
        }
        if AXHelpers.str(start, kAXRoleAttribute) == "AXTextArea" { out["text"] = String(AXHelpers.str(start, kAXValueAttribute).prefix(200)) }
        if let window = ui(start, kAXWindowAttribute) { out["to"] = fields(window) }
        return out
    }

    /// The first words in an item of a list: a file's name, a mail's sender.
    private static func name(_ el: AXUIElement) -> String {
        var queue = [el], n = 0
        while !queue.isEmpty, n < 40 {
            let e = queue.removeFirst(); n += 1
            for key in [kAXValueAttribute, kAXTitleAttribute, kAXFilenameAttribute, kAXDescriptionAttribute] {
                let s = AXHelpers.str(e, key).trimmingCharacters(in: .whitespacesAndNewlines)
                if !s.isEmpty { return String(s.prefix(80)) }
            }
            queue += AXHelpers.children(e)
        }
        return ""
    }

    /// "To: Anna", "Subject: Lunch" of a window in which a message is written.
    private static func fields(_ window: AXUIElement) -> [String] {
        var out: [String] = [], queue = [window], n = 0
        while !queue.isEmpty, n < 160, out.count < 3 {
            let e = queue.removeFirst(); n += 1
            let role = AXHelpers.str(e, kAXRoleAttribute)
            if role == "AXTextField" || role == "AXComboBox", AXHelpers.str(e, kAXSubroleAttribute) != "AXSecureTextField" {
                let label = own(e).first { $0.range(of: "^(to|cc|subject|à|objet|para|asunto)\\b", options: [.regularExpression, .caseInsensitive]) != nil } ?? ""
                let value = AXHelpers.str(e, kAXValueAttribute)
                if !label.isEmpty, !value.isEmpty { out.append("\(label) \(value.prefix(80))") }
            }
            queue += AXHelpers.children(e)
        }
        return out
    }
}
