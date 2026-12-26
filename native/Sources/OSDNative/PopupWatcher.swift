import AppKit
import ApplicationServices
import Security

/// `popups`: the questions open now. Those of macOS itself, whichever app caused them (permission prompts, "downloaded from the
/// internet", the accessibility prompt; a password window is named only, never read), floating alerts of any app, and the sheets and dialogs
/// of the app that is being worked in. `popup_press`: one button of one of them. What to press is decided by the service, from
/// fixed rules (src/agent/popups.js, src/rules/); this side reads, and presses only what is still exactly what was read.
final class PopupWatcher: @unchecked Sendable {
    static let shared = PopupWatcher()
    static let hosts: Set<String> = ["com.apple.UserNotificationCenter", "com.apple.coreservices.uiagent", "com.apple.accessibility.universalAccessAuthWarn",
        "com.apple.loginwindow", "com.apple.ProblemReporter", "com.apple.ReportCrash", "com.apple.SoftwareUpdateNotificationManager", "com.apple.CoreLocationAgent"]
    static let passwords: Set<String> = ["com.apple.SecurityAgent", "com.apple.LocalAuthentication.UIAgent"]
    /// Parts of the screen, not questions.
    private static let furniture: Set<String> = ["com.apple.dock", "com.apple.controlcenter", "com.apple.WindowManager", "com.apple.systemuiserver", "com.apple.Spotlight", "com.solomon.macpilot"]
    private static let news = [kAXWindowCreatedNotification, kAXSheetCreatedNotification, kAXFocusedWindowChangedNotification]

    struct Button {
        let el: AXUIElement, title: String, isDefault: Bool, isCancel: Bool
        /// A banner has no button to close it, but an action of that name.
        var action = kAXPressAction as String
    }
    struct Popup {
        let pid: pid_t, app: String, name: String, kind: String, box: AXUIElement, title: String, text: String, buttons: [Button]
        /// The same words and buttons in the same app: another box, or one that changed, has another id.
        var id: String { "\(pid)-" + String(([app, title, text] + buttons.map(\.title)).joined(separator: "\u{1}").utf8.reduce(UInt64(5381)) { ($0 << 5) &+ $0 &+ UInt64($1) }, radix: 36) }
    }

    private let lock = NSLock()
    private var observers: [pid_t: AXObserver] = [:]
    /// Set by macOS when a watched app opens a window; `list` answers an unchanged app without reading it again.
    private var dirty: Set<pid_t> = []
    private var known: [pid_t: (popups: [Popup], at: Date)] = [:]
    private var silent: [pid_t: Date] = [:]
    private var reading: Set<pid_t> = []
    private var signers: [pid_t: (launched: Date?, name: String)] = [:]

    // MARK: Reading

    func list(app work: pid_t?, banners: Bool = false, onlySystem: Bool = false) -> [[String: Any]] {
        let shown = Self.windowsByOwner(), work = work ?? NSWorkspace.shared.frontmostApplication?.processIdentifier
        // Every app is asked at the same time, and the boxes of macOS decide how long to wait: an app that does not answer (it waits for the
        // very box that asks about it) once held up the list for 11 s, and the box on the screen was reported as none (2026-12-25).
        let found = Found(), system = DispatchGroup(), others = DispatchGroup()
        for (i, app) in NSWorkspace.shared.runningApplications.enumerated() {
            let pid = app.processIdentifier
            guard let layers = shown[pid], let id = Self.name(app), !onlySystem || Self.hosts.contains(id) else { continue }
            if Self.passwords.contains(id) { found.put(i, [["app": id, "password": true, "kind": "password", "signer": signer(app)]]); continue }
            guard let kind = kind(app, id, layers, work), banners || kind != "banner" else { continue }
            let free = lock.withLock { seen[pid] = kind; return reading.insert(pid).inserted }
            guard free else { continue } // still waiting for its last answer
            DispatchQueue.global(qos: .userInitiated).async(group: kind == "system" ? system : others) { [self] in
                found.put(i, popups(app, id, kind).map { describe($0, app) })
                lock.withLock { _ = reading.remove(pid) }
            }
        }
        _ = system.wait(timeout: .now() + 1.2)
        _ = others.wait(timeout: .now() + (found.any ? 0.15 : 0.6))
        return found.all
    }

    /// What the apps answered, in their order.
    private final class Found: @unchecked Sendable {
        private let lock = NSLock()
        private var got: [Int: [[String: Any]]] = [:]
        func put(_ i: Int, _ p: [[String: Any]]) { lock.withLock { got[i] = p } }
        var all: [[String: Any]] { lock.withLock { got.sorted { $0.key < $1.key }.flatMap(\.value) } }
        var any: Bool { !all.isEmpty }
    }

    private func kind(_ app: NSRunningApplication, _ id: String, _ layers: Set<Int>, _ work: pid_t?) -> String? {
        if id == Self.banners { return "banner" }
        // The program that shows Force Quit, restart, shut down and log out also shows the lock screen: that one is never read.
        if id == "com.apple.loginwindow", Self.locked { return nil }
        if Self.hosts.contains(id) { return "system" }
        if Self.furniture.contains(id) { return nil }
        if app.processIdentifier == work { return "app" }
        // Many small programs of macOS exist only to ask one thing (a disk in use: UnmountAssistantAgent). Their dialogs float over all windows.
        if id.hasPrefix("com.apple."), app.bundleURL?.path.hasPrefix("/System/") == true, layers.contains(where: { (1...19).contains($0) }) { return "system" }
        // An alert that floats above everything (any window level over the normal one) of an app that has no Dock icon or is not in front.
        return app.activationPolicy != .prohibited && layers.contains { $0 > 0 } ? "floating" : nil
    }

    private func describe(_ p: Popup, _ app: NSRunningApplication) -> [String: Any] {
        ["id": p.id, "app": p.app, "name": p.name, "kind": p.kind, "signer": signer(app), "title": p.title, "text": p.text, "buttons": p.buttons.map(\.title),
         "default": p.buttons.first(where: \.isDefault)?.title ?? "", "cancel": p.buttons.first(where: \.isCancel)?.title ?? "", "asker": p.kind == "system" ? asker(p.text) : ""]
    }

    /// Does the app answer at all? One that does not is left alone for a while.
    private func answers(_ pid: pid_t) -> Bool {
        if let at = lock.withLock({ silent[pid] }), Date().timeIntervalSince(at) < 5 { return false }
        let ax = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(ax, 0.25)
        var role: CFTypeRef?
        let mute = AXUIElementCopyAttributeValue(ax, kAXRoleAttribute as CFString, &role) == .cannotComplete
        lock.withLock { silent[pid] = mute ? Date() : nil }
        return !mute
    }

    private func popups(_ app: NSRunningApplication, _ id: String, _ kind: String) -> [Popup] {
        let pid = app.processIdentifier
        guard answers(pid) else { return [] }
        watch(pid)
        let fresh: [Popup]? = lock.withLock {
            guard !dirty.contains(pid), let k = known[pid], k.popups.isEmpty, Date().timeIntervalSince(k.at) < 1 else { return nil }
            return k.popups
        }
        if let fresh { return fresh }
        lock.withLock { _ = dirty.remove(pid) }
        let ax = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(ax, 0.4)
        let windows = AXHelpers.attr(ax, kAXWindowsAttribute) as? [AXUIElement] ?? []
        var found: [Popup] = []
        if kind == "banner" { found = Self.readBanners(windows, pid: pid, app: id, name: app.localizedName ?? id) } else { for w in windows.prefix(8) {
            for box in kind == "system" ? [w] : Self.boxes(w) {
                if let p = Self.read(box, pid: pid, app: id, name: app.localizedName ?? id, kind: kind) { found.append(p) }
            }
        } }
        lock.withLock { known[pid] = (found, Date()) }
        return found
    }

    /// The window itself when it is a dialog, else its sheets.
    private static func boxes(_ w: AXUIElement) -> [AXUIElement] {
        let sub = AXHelpers.str(w, kAXSubroleAttribute)
        if sub == "AXDialog" || sub == "AXSystemDialog" || (AXHelpers.attr(w, kAXModalAttribute) as? Bool) == true { return [w] }
        return AXHelpers.children(w).filter { AXHelpers.str($0, kAXRoleAttribute) == kAXSheetRole }
    }

    private static func read(_ box: AXUIElement, pid: pid_t, app: String, name: String, kind: String) -> Popup? {
        let first = element(box, kAXDefaultButtonAttribute), cancel = element(box, kAXCancelButtonAttribute)
        var texts: [String] = [], buttons: [Button] = [], queue = [box], n = 0
        while !queue.isEmpty, n < 200 {
            let e = queue.removeFirst(); n += 1
            let role = AXHelpers.str(e, kAXRoleAttribute)
            if role == "AXWebArea" { continue } // the words of a web site are the site's, never a question of the app
            if role == "AXStaticText" { texts.append(AXHelpers.str(e, kAXValueAttribute)) }
            if role == "AXButton", (AXHelpers.attr(e, kAXEnabledAttribute) as? Bool) != false {
                let t = AXHelpers.str(e, kAXTitleAttribute)
                if !t.isEmpty { buttons.append(Button(el: e, title: t, isDefault: first.map { CFEqual($0, e) } ?? false, isCancel: cancel.map { CFEqual($0, e) } ?? false)) }
            }
            queue += AXHelpers.children(e)
        }
        guard !buttons.isEmpty else { return nil }
        let text = String(texts.filter { !$0.isEmpty }.joined(separator: " ").prefix(600))
        return Popup(pid: pid, app: app, name: name, kind: kind, box: box, title: AXHelpers.str(box, kAXTitleAttribute), text: text, buttons: buttons)
    }

    private static func element(_ el: AXUIElement, _ key: String) -> AXUIElement? {
        guard let v = AXHelpers.attr(el, key), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
        return (v as! AXUIElement)
    }

    /// The window levels each process has on screen, those above the normal one too.
    private static func windowsByOwner() -> [pid_t: Set<Int>] {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return list.reduce(into: [:]) { all, w in
            guard let pid = w[kCGWindowOwnerPID as String] as? pid_t, let layer = w[kCGWindowLayer as String] as? Int else { return }
            all[pid, default: []].insert(layer)
        }
    }

    // MARK: Who made it

    /// "apple", the maker's team id, or "" for a program nobody signed (or whose signature is broken).
    func signer(_ app: NSRunningApplication) -> String {
        let pid = app.processIdentifier
        if let s = lock.withLock({ signers[pid] }), s.launched == app.launchDate { return s.name }
        let name = Self.signer(of: pid)
        lock.withLock { signers[pid] = (app.launchDate, name) }
        return name
    }

    private static func signer(of pid: pid_t) -> String {
        var code: SecCode?, apple: SecRequirement?, info: CFDictionary?, still: SecStaticCode?
        guard SecCodeCopyGuestWithAttributes(nil, [kSecGuestAttributePid: pid] as CFDictionary, [], &code) == errSecSuccess, let code,
              SecCodeCheckValidity(code, [], nil) == errSecSuccess else { return "" }
        if SecRequirementCreateWithString("anchor apple" as CFString, [], &apple) == errSecSuccess, SecCodeCheckValidity(code, [], apple) == errSecSuccess { return "apple" }
        guard SecCodeCopyStaticCode(code, [], &still) == errSecSuccess, let still,
              SecCodeCopySigningInformation(still, SecCSFlags(rawValue: kSecCSSigningInformation), &info) == errSecSuccess else { return "" }
        return (info as? [String: Any])?[kSecCodeInfoTeamIdentifier as String] as? String ?? ""
    }

    // MARK: Hearing of new windows

    private func watch(_ pid: pid_t) {
        guard lock.withLock({ observers[pid] == nil }) else { return }
        var made: AXObserver?
        let heard: AXObserverCallback = { _, el, _, _ in
            var pid: pid_t = 0
            AXUIElementGetPid(el, &pid)
            PopupWatcher.shared.lock.withLock { _ = PopupWatcher.shared.dirty.insert(pid) }
        }
        guard AXObserverCreate(pid, heard, &made) == .success, let made else { return }
        let ax = AXUIElementCreateApplication(pid)
        for n in Self.news { AXObserverAddNotification(made, ax, n as CFString, nil) }
        CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(made), .defaultMode)
        lock.withLock {
            observers = observers.filter { kill($0.key, 0) == 0 }
            observers[pid] = made
        }
    }

    /// A script or a tool has no bundle id; its box is a box all the same.
    private static func name(_ app: NSRunningApplication) -> String? { app.bundleIdentifier ?? app.executableURL.map { "process.\($0.lastPathComponent)" } }

    static func sort(_ bundle: String) -> String { bundle == banners ? "banner" : hosts.contains(bundle) ? "system" : "app" }

    /// The kind each program was last listed as.
    private var seen: [pid_t: String] = [:]

    // MARK: Pressing

    /// Presses `button` (its whole name) in the popup that was read as `id`. The box is read anew first: another process, other words or
    /// another set of buttons give another id, and nothing is pressed. Never in a password window, whoever asks.
    func press(id: String, button: String) -> [String: Any] {
        guard let pid = pid_t(id.split(separator: "-").first ?? ""), let app = NSRunningApplication(processIdentifier: pid), let bundle = Self.name(app) else { return ["result": "gone"] }
        guard !Self.passwords.contains(bundle), !Self.furniture.contains(bundle) else { return ["result": "refused"] }
        // The same kind it was listed as: the kind decides which of its windows count as a box.
        let kind = lock.withLock { () -> String in dirty.insert(pid); return seen[pid] ?? Self.sort(bundle) }
        guard let p = popups(app, bundle, kind).first(where: { $0.id == id }) else { return ["result": "changed"] }
        let fits = p.buttons.filter { $0.title == button }
        guard fits.count == 1, let b = fits.first else { return ["result": fits.isEmpty ? "changed" : "unclear"] }
        // A question about Jarvis itself is answered behind other windows too: who asks was checked, and only macOS can show it.
        guard bundle == Self.banners || (Self.hosts.contains(bundle) && asker(p.text) == Self.own) || Self.reachable(b.el, pid: pid) else { return ["result": "covered"] }
        // It can answer an error although the press worked, so what counts is whether the box went away.
        let said = AXUIElementPerformAction(b.el, b.action as CFString)
        for _ in 0..<16 {
            usleep(60_000)
            lock.withLock { _ = dirty.insert(pid) }
            if !popups(app, bundle, kind).contains(where: { $0.id == id }) { return ["result": "closed"] }
        }
        return ["result": said == .success ? "open" : "failed"]
    }

    /// Nothing of another program lies over the middle of the button.
    private static func reachable(_ el: AXUIElement, pid: pid_t) -> Bool {
        guard let f = AXHelpers.frame(el) else { return false }
        var hit: AXUIElement?, owner: pid_t = 0
        guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(f.midX), Float(f.midY), &hit) == .success, let hit else { return false }
        AXUIElementGetPid(hit, &owner)
        return owner == pid
    }
}
