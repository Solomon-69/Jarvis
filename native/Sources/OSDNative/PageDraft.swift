import ApplicationServices
import Foundation

/// Is something written on the page in front that would be lost if another page took its place: a comment, a message, a form that is filled in?
/// Search boxes do not count. Looked at for a quarter of a second at most; what was not read by then counts as nothing.
enum PageDraft {
    private static let most = 4000, longest = 0.25
    private static let search = try! NSRegularExpression(pattern: "search|recherch|busca|cerca|such|query|address|url|filter", options: .caseInsensitive)

    static func text(pid: pid_t) -> String? {
        guard let win = AXHelpers.mainWindowElement(pid: pid), let page = AXSettle.webArea(win, depth: 0) else { return nil }
        let end = Date().addingTimeInterval(longest)
        var line = [page], at = 0
        while at < line.count, at < most, Date() < end {
            let el = line[at]
            at += 1
            let role = AXHelpers.str(el, kAXRoleAttribute)
            if ["AXTextArea", "AXTextField", "AXComboBox"].contains(role) {
                if let words = draft(el, role) { return words }
                continue
            }
            if role != "AXStaticText", role != "AXImage" { line.append(contentsOf: AXHelpers.children(el)) }
        }
        return nil
    }

    private static func draft(_ el: AXUIElement, _ role: String) -> String? {
        let value = AXHelpers.str(el, kAXValueAttribute).trimmingCharacters(in: .whitespacesAndNewlines), hint = AXHelpers.str(el, kAXPlaceholderValueAttribute)
        guard value.count > 2, value != hint, AXHelpers.str(el, kAXSubroleAttribute) != "AXSearchField", AXHelpers.bool(el, kAXEnabledAttribute) != false else { return nil }
        let names = [hint, AXHelpers.str(el, kAXTitleAttribute), AXHelpers.str(el, kAXDescriptionAttribute), AXHelpers.str(el, "AXDOMIdentifier")].joined(separator: " ")
        guard search.firstMatch(in: names, range: NSRange(names.startIndex..., in: names)) == nil else { return nil }
        var may = DarwinBoolean(false) // text that is only shown in a box is nobody's draft
        guard AXUIElementIsAttributeSettable(el, kAXValueAttribute as CFString, &may) == .success, may.boolValue else { return nil }
        return String(value.prefix(60))
    }
}
