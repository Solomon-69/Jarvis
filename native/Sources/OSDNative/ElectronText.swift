import AppKit
import ApplicationServices
import Foundation

/// The text box of an Electron or web app written in one go through Accessibility: at once and whole, where single keys took a second
/// for every 20 letters and could lose some. Only where nothing else than words can be lost by it, and only believed after reading it back.
enum ElectronText {
    /// The box the keyboard is in, when it is one for words.
    static func box(pid: pid_t) -> AXUIElement? {
        guard let f = AXHelpers.attr(AXUIElementCreateApplication(pid), kAXFocusedUIElementAttribute), CFGetTypeID(f) == AXUIElementGetTypeID() else {
            // An Electron app behind another one names no focus: the box that typing would go to.
            return AppResolver.isElectron(pid: pid) ? (try? TextInput.findEditableElement(pid: pid, isElectron: true)).flatMap { $0 }.flatMap { isBox($0) ? $0 : nil } : nil
        }
        let el = f as! AXUIElement
        return isBox(el) ? el : nil
    }

    static func isBox(_ el: AXUIElement) -> Bool {
        ["AXTextArea", "AXTextField", "AXComboBox"].contains(AXHelpers.str(el, kAXRoleAttribute)) && AXHelpers.str(el, kAXSubroleAttribute) != "AXSecureTextField"
    }

    /// Adds `text` at the end, or in place of everything when everything is selected. False: not written, nothing changed.
    static func write(_ el: AXUIElement, _ text: String) -> Bool {
        guard isBox(el), settable(el), !text.contains("\t"), !isCode(el) else { return false }
        let raw = AXHelpers.str(el, kAXValueAttribute), before = bare(raw).isEmpty || allSelected(el, raw) ? "" : raw
        guard before.isEmpty || (onlyWords(el) && caretAtEnd(el, raw)) else { return false }
        return set(el, before + text)
    }

    /// Selects everything in the box; true once it is.
    static func selectAll(_ el: AXUIElement) -> Bool {
        let raw = AXHelpers.str(el, kAXValueAttribute)
        var all = CFRange(location: 0, length: raw.utf16.count)
        guard !bare(raw).isEmpty, let v = AXValueCreate(.cfRange, &all), AXUIElementSetAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, v) == .success else { return false }
        return poll { allSelected(el, raw) }
    }

    /// Empties the box when everything in it is selected.
    static func clearSelected(_ el: AXUIElement) -> Bool {
        settable(el) && !isCode(el) && allSelected(el, AXHelpers.str(el, kAXValueAttribute)) && set(el, "")
    }

    private static func set(_ el: AXUIElement, _ wanted: String) -> Bool {
        let old = AXHelpers.str(el, kAXValueAttribute)
        guard AXUIElementSetAttributeValue(el, kAXValueAttribute as CFString, wanted as CFString) == .success else { return false }
        // A space at the end is dropped by some boxes: then the keys do it.
        let space = wanted.last == " "
        if poll({ let now = AXHelpers.str(el, kAXValueAttribute); return bare(now) == bare(wanted) && (!space || now.last == " " || now.last == "\u{a0}") }) {
            var end = CFRange(location: AXHelpers.str(el, kAXValueAttribute).utf16.count, length: 0)
            if let v = AXValueCreate(.cfRange, &end) { AXUIElementSetAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, v) }
            return true
        }
        // Half taken: as it was, so that the keys start from the same text.
        if AXHelpers.str(el, kAXValueAttribute) != old { AXUIElementSetAttributeValue(el, kAXValueAttribute as CFString, old as CFString) }
        return false
    }

    static func bare(_ s: String) -> String {
        s.replacingOccurrences(of: "\r", with: "\n").replacingOccurrences(of: "\u{200b}", with: "").replacingOccurrences(of: "\u{a0}", with: " ").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func allSelected(_ el: AXUIElement, _ raw: String) -> Bool {
        let chosen = bare(AXHelpers.str(el, kAXSelectedTextAttribute))
        return !chosen.isEmpty && chosen.count >= bare(raw).count
    }

    private static func caretAtEnd(_ el: AXUIElement, _ raw: String) -> Bool {
        guard let v = AXHelpers.attr(el, kAXSelectedTextRangeAttribute), CFGetTypeID(v) == AXValueGetTypeID() else { return false }
        var r = CFRange()
        return AXValueGetValue(v as! AXValue, .cfRange, &r) && r.length == 0 && r.location >= bare(raw).utf16.count
    }

    /// No pictures, links, mentions or lists inside, which a plain value would wipe out.
    private static func onlyWords(_ el: AXUIElement, _ depth: Int = 0) -> Bool {
        let kids = AXHelpers.attr(el, kAXChildrenAttribute) as? [AXUIElement] ?? []
        return depth < 5 && kids.count < 60 && kids.allSatisfy { ["AXStaticText", "AXGroup"].contains(AXHelpers.str($0, kAXRoleAttribute)) && onlyWords($0, depth + 1) }
    }

    /// A code editor keeps its own copy of the text and does not notice this.
    private static func isCode(_ el: AXUIElement) -> Bool {
        AXHelpers.str(el, kAXRoleDescriptionAttribute).lowercased() == "editor" || AXHelpers.str(el, kAXDescriptionAttribute).lowercased().contains("not accessible")
    }

    private static func settable(_ el: AXUIElement) -> Bool {
        var yes = DarwinBoolean(false)
        return AXUIElementIsAttributeSettable(el, kAXValueAttribute as CFString, &yes) == .success && yes.boolValue
    }

    static func poll(for ms: Int = 160, _ ok: () -> Bool) -> Bool {
        for _ in 0..<(ms / 10) { if ok() { return true }; usleep(10_000) }
        return ok()
    }
}

extension Router {
    /// "write": the whole text into the box of an Electron app at once, or `wrote: false` with nothing changed.
    func writeOp(app: ResolvedApp, text: String) throws -> [String: Any] {
        guard !text.isEmpty else { return ["wrote": false] }
        return try inputGate.shared {
            switch try WholeText.write(app: app, text: text) {
            case .wrote(let evidence): return ["wrote": true, "effect": "confirmed", "verified": true, "evidence": evidence]
            case .partly: return ["wrote": false, "partly": true]
            case .no: return ["wrote": false]
            }
        }
    }
}

/// Whether a key that changes text did: the box is read before and after. Keys used to report "sent", and a planner took that for done.
struct KeyReadback {
    private static let removing: Set<String> = ["delete", "backspace", "forwarddelete", "forward_delete", "kp_delete", "cmd+x", "command+x", "super+x"]
    private static let selecting: Set<String> = ["cmd+a", "command+a", "super+a"]
    let box: AXUIElement, before: String, selects: Bool

    init?(pid: pid_t, spec: String) {
        let key = spec.lowercased().replacingOccurrences(of: " ", with: ""), last = key.split(separator: "+").last.map(String.init) ?? key
        let removes = Self.removing.contains(key) || (Self.removing.contains(last) && !key.contains("shift"))
        selects = Self.selecting.contains(key)
        guard removes || selects, let box = ElectronText.box(pid: pid) else { return nil }
        self.box = box
        before = AXHelpers.str(box, kAXValueAttribute)
    }

    /// Chrome's address field does not listen to cmd+a after a click: the new address was typed into the middle of the old one. Selected directly, it is.
    func selectsAddress(pid: pid_t) -> Bool { selects && AddressKeys.wanted(pid: pid, box) }

    /// Done without a key, in an Electron or web box: nil when only the key can do it.
    func direct() -> [String: Any]? {
        guard selects ? ElectronText.selectAll(box) : ElectronText.clearSelected(box) else { return nil }
        return reply(true).merging(["route": "ax", "pressed": 1]) { a, _ in a }
    }

    func check(_ out: [String: Any]) -> [String: Any] {
        guard !selects, !ElectronText.bare(before).isEmpty else { return out }
        return out.merging(reply(ElectronText.poll(for: 220) { AXHelpers.str(box, kAXValueAttribute) != before })) { _, b in b }
    }

    private func reply(_ ok: Bool) -> [String: Any] {
        let now = ElectronText.bare(AXHelpers.str(box, kAXValueAttribute))
        if selects { return ["effect": "confirmed", "verified": true, "evidence": "all \(now.count) characters are selected"] }
        if ok { return ["effect": "confirmed", "verified": true, "evidence": now.isEmpty ? "the text box is empty now" : "the text box now holds \(now.count) characters: “\(now.suffix(60))”"] }
        return ["effect": "suspected_noop", "verified": false, "evidence": "the text box still holds the same \(now.count) characters: “\(now.prefix(60))”",
                "hint": "click into the box, press cmd+a, then delete"]
    }
}
