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

    private static func words(_ e: AXUIElement) -> String {
        [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute].map { AXHelpers.str(e, $0) }.filter { !$0.isEmpty }.joined(separator: ", ").replacingOccurrences(of: "\n", with: " ")
    }
    private static func actions(_ e: AXUIElement) -> [String] {
        var acts: CFArray?
        AXUIElementCopyActionNames(e, &acts)
        return acts as? [String] ?? []
    }

    /// Opens Control Center (one icon per desktop and screen; only that of the desktop shown now opens it, and it is the last one), does `work`, closes it.
    private static func opened<T>(_ work: () async throws -> T) async throws -> T {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        // macOS 27 keeps the icon in MenuBarAgent, older ones in Control Center itself.
        let icons = ["com.apple.MenuBarAgent", "com.apple.controlcenter"].compactMap { app($0) }.flatMap { every($0, 8) { id($0) == "com.apple.menuextra.controlcenter" } }
        guard !icons.isEmpty else { throw NativeError.notFound("no Control Center in the menu bar") }
        await close() // one left open may show the inside of a switch
        for icon in icons.reversed() where panel() == nil {
            AXUIElementPerformAction(icon, kAXPressAction as CFString)
            _ = await until(900, panel)
        }
        guard panel() != nil else { throw NativeError.notFound("Control Center did not open") }
        do { let out = try await work(); Task { await close() }; return out } catch { await close(); throw error }
    }
    /// Escape leaves the inside of a switch first, then the panel.
    private static func close() async {
        for _ in 0..<3 where panel() != nil {
            try? Desk.systemKey(code: 53, mods: [])
            _ = await until(500) { panel() == nil ? true : nil }
        }
    }

    /// The switch or slider `part` names: the end or the start of its own name in Control Center.
    private static func control(_ part: String) async -> AXUIElement? {
        await until(900) { panel().flatMap { find($0, 8) { let i = id($0); return !i.isEmpty && i.contains(part) && ["AXCheckBox", "AXSlider", "AXButton"].contains(AXHelpers.str($0, kAXRoleAttribute)) } } }
    }

    /// What Control Center holds now, or what stands behind one of its switches (`part`): the words and state of each.
    static func parts(_ part: String = "") async throws -> [String: Any] {
        try await opened {
            if !part.isEmpty { try await details(part) } else { try? await Task.sleep(nanoseconds: 200_000_000) }
            return ["parts": rows().map { e -> [String: Any] in ["id": id(e), "role": AXHelpers.str(e, kAXRoleAttribute), "words": words(e), "on": on(e)] }]
        }
    }
    private static func rows() -> [AXUIElement] {
        panel().map { every($0, 12) { ["AXCheckBox", "AXSlider", "AXButton", "AXRadioButton", "AXDisclosureTriangle"].contains(AXHelpers.str($0, kAXRoleAttribute)) } } ?? []
    }
    private static func details(_ part: String) async throws {
        let box = part.hasPrefix("module-") ? await until(900, { panel().flatMap { find($0, 8) { id($0) == part } } }) : await control(part)
        guard let box, let show = part.hasPrefix("module-") ? kAXPressAction as String : actions(box).first(where: { $0.contains("show details") }) else { throw NativeError.notFound("nothing more stands behind that switch") }
        let before = rows().map(words)
        AXUIElementPerformAction(box, show as CFString)
        guard await until(1500, { let now = rows().map(words); return now.isEmpty || now == before ? nil : true }) != nil else { throw NativeError.failed("its choices did not open") }
        try? await Task.sleep(nanoseconds: 250_000_000)
    }

    /// Picks what stands behind a switch: "Contacts Only" for AirDrop, a network, a device. Only one match counts.
    static func choose(_ part: String, _ want: String, on state: Bool? = nil) async throws -> [String: Any] {
        try await opened {
            try await details(part)
            let all = rows(), low = want.lowercased()
            let hits = all.filter { words($0).lowercased() == low }, near = all.filter { words($0).lowercased().hasPrefix(low) }.isEmpty ? all.filter { words($0).lowercased().contains(low) } : all.filter { words($0).lowercased().hasPrefix(low) }
            guard let hit = hits.first ?? (near.count == 1 ? near.first : nil) else { throw NativeError.notFound("no single choice \"\(want)\"; it shows: \(all.map(words).filter { !$0.isEmpty }.prefix(30).joined(separator: " | "))") }
            let was = on(hit), name = words(hit)
            if state == was { return ["chose": name, "was": was, "on": was] }
            guard AXUIElementPerformAction(hit, kAXPressAction as CFString) == .success else { throw NativeError.failed("the choice did not take the press") }
            // A choice of one among several closes the panel: then it is taken. A switch stays and shows its new state.
            let gone = { panel() == nil || AXHelpers.str(hit, kAXRoleAttribute).isEmpty }
            guard await until(1500, { gone() || on(hit) != was ? true : nil }) != nil else { throw NativeError.failed("the choice did not change") }
            return ["chose": name, "was": was, "on": gone() ? !was : on(hit)]
        }
    }

    /// A slider, from 0 to 1.
    static func slide(_ part: String, to: Double) async throws -> [String: Any] {
        try await opened {
            guard let bar = await control(part) else { throw NativeError.notFound("Control Center does not show that slider") }
            let value = { (AXHelpers.attr(bar, kAXValueAttribute) as? NSNumber)?.doubleValue ?? -1 }, was = value()
            guard AXUIElementSetAttributeValue(bar, kAXValueAttribute as CFString, NSNumber(value: min(1, max(0, to)))) == .success else { throw NativeError.failed("the slider did not move") }
            _ = await until(800) { abs(value() - to) < 0.03 ? true : nil }
            return ["was": was, "now": value()]
        }
    }

    /// `want` nil: only looks.
    static func flip(_ part: String, want: Bool?) async throws -> [String: Any] {
        try await opened {
            guard let box = await control(part) else { throw NativeError.notFound("Control Center does not show that switch") }
            let before = on(box)
            if let want, want != before {
                guard AXUIElementPerformAction(box, kAXPressAction as CFString) == .success else { throw NativeError.failed("the switch did not take the press") }
                guard await until(2500, { on(box) == want ? true : nil }) != nil else { throw NativeError.failed("the switch did not change") }
            }
            return ["was": before, "on": on(box), "words": words(box)]
        }
    }
}
