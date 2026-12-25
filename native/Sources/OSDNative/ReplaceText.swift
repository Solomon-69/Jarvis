import ApplicationServices
import Foundation

/// "Replace test with check" in the text the cursor is in: every place is selected and written over, from the end to the start, so the rest
/// keeps its look and Undo works. Done through Accessibility: no Find panel, no key presses.
enum ReplaceText {
    static func run(pid: pid_t, find: String, with new: String) throws -> [String: Any] {
        guard !find.isEmpty else { throw NativeError.invalidArgs("replace needs the words to find") }
        let app = AXUIElementCreateApplication(pid)
        guard let f = AXHelpers.attr(app, kAXFocusedUIElementAttribute) else { throw NativeError.notFound("no text has the cursor") }
        let el = f as! AXUIElement
        let role = AXHelpers.str(el, kAXRoleAttribute)
        guard ["AXTextArea", "AXTextField"].contains(role), AXHelpers.str(el, kAXSubroleAttribute) != "AXSecureTextField" else { throw NativeError.notFound("no text has the cursor") }
        let text = AXHelpers.str(el, kAXValueAttribute) as NSString
        var at: [NSRange] = [], from = 0
        while from < text.length {
            let r = text.range(of: find, options: [.caseInsensitive], range: NSRange(location: from, length: text.length - from))
            if r.location == NSNotFound { break }
            if whole(r, in: text, find) { at.append(r) }
            from = r.location + max(1, r.length)
        }
        guard !at.isEmpty else { throw NativeError.notFound("\"\(find)\" is not in the text") }
        guard at.count <= 500 else { throw NativeError.failed("\(at.count) places are too many for this") }
        for r in at.reversed() {
            var range = CFRange(location: r.location, length: r.length)
            guard let v = AXValueCreate(.cfRange, &range),
                  AXUIElementSetAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, v) == .success,
                  AXUIElementSetAttributeValue(el, kAXSelectedTextAttribute as CFString, cased(new, like: text.substring(with: r)) as CFString) == .success
            else { throw NativeError.failed("the text here cannot be changed directly") }
        }
        let now = AXHelpers.str(el, kAXValueAttribute) as NSString
        guard now.length == text.length + at.count * ((new as NSString).length - (find as NSString).length) else { throw NativeError.failed("the text did not change as it should") }
        return ["count": at.count]
    }

    /// "test" is not replaced inside "latest": only where the words stand by themselves.
    private static func whole(_ r: NSRange, in text: NSString, _ find: String) -> Bool {
        let letters = CharacterSet.alphanumerics
        func letter(_ i: Int) -> Bool { i >= 0 && i < text.length && (UnicodeScalar(text.character(at: i)).map(letters.contains) ?? true) }
        let f = find as NSString
        let first = UnicodeScalar(f.character(at: 0)).map(letters.contains) ?? false, last = UnicodeScalar(f.character(at: f.length - 1)).map(letters.contains) ?? false
        return !(first && letter(r.location - 1)) && !(last && letter(r.location + r.length))
    }

    /// "Test" becomes "Check" where "test" becomes "check".
    private static func cased(_ new: String, like old: String) -> String {
        guard let a = old.first, a.isUppercase, let b = new.first, b.isLowercase else { return new }
        return b.uppercased() + new.dropFirst()
    }
}
