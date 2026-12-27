import AppKit
import ApplicationServices
import OSDNativeSupport

/// Tables on a TextEdit page. The open page is read and written the way a person moves it, Select All with Copy and Paste from the app's own
/// menu, so what is not saved yet counts and Command-Z takes a change back; the user's clipboard is put back. A closed file is changed as a file.
enum TextTable {
    static func run(_ req: [String: Any], pid: pid_t?) throws -> [String: Any] {
        do { return try work(req, pid: pid) } catch let e as RichTable.Failed { throw NativeError.failed(e.description) }
    }

    private static func work(_ req: [String: Any], pid: pid_t?) throws -> [String: Any] {
        let what = req["do"] as? String ?? "", values = req["rows"] as? [[String]] ?? [], title = req["title"] as? String
        if let path = req["path"] as? String {
            let url = URL(fileURLWithPath: path)
            if what == "make" { let page = RichTable.added(values, title: title); try rtf(page).write(to: url, options: .atomic); return ["rows": values] }
            let page = try NSAttributedString(url: url, options: [:], documentAttributes: nil)
            return try change(page, req, what) { try rtf($0).write(to: url, options: .atomic) }
        }
        guard let pid else { throw NativeError.invalidArgs("texttable needs a path or an app") }
        return try live(pid: pid, req, what, values: values, title: title)
    }

    private static func rtf(_ page: NSAttributedString) throws -> Data {
        try page.data(from: NSRange(location: 0, length: page.length), documentAttributes: [.documentType: NSAttributedString.DocumentType.rtf])
    }

    /// Reads the table asked for and, for "change", hands the new page to `write`.
    private static func change(_ page: NSAttributedString, _ req: [String: Any], _ what: String, write: (NSAttributedString) throws -> Void) throws -> [String: Any] {
        let all = RichTable.find(in: page), n = req["table"] as? Int ?? 1
        guard !all.isEmpty else { throw NativeError.notFound("there is no table on this page") }
        guard n >= 1, n <= all.count else { throw NativeError.notFound("this page has \(all.count) table\(all.count == 1 ? "" : "s")") }
        let found = all[n - 1]
        if what == "read" { return ["rows": RichTable.texts(found.rows), "tables": all.count] }
        let changed = try RichTable.change(found.rows, cells: req["cells"] as? [String: String] ?? [:], remove: req["remove"] as? [String] ?? [], sortBy: req["sort_by"] as? String,
                                        descending: req["descending"] as? Bool ?? false, add: req["add"] as? [[String]] ?? [])
        let rows = try RichTable.styled(changed, req["style"] as? [String: [String: Any]] ?? [:])
        try write(RichTable.replaced(found, by: rows, in: page))
        return ["rows": RichTable.texts(rows), "tables": all.count]
    }

    private static func live(pid: pid_t, _ req: [String: Any], _ what: String, values: [[String]], title: String?) throws -> [String: Any] {
        guard let win = AXHelpers.mainWindowElement(pid: pid), let box = area(win) else { throw NativeError.notFound("no page is open") }
        // A new page was asked for: words of any other page are never touched (lakes, 27 Dec 2026).
        if what == "add", req["blank"] as? Bool == true, !AXHelpers.str(box, kAXValueAttribute).isEmpty { throw NativeError.failed("the page in front is not the new, empty one: nothing was written") }
        var out: [String: Any] = [:]
        let marked = AXHelpers.attr(box, kAXSelectedTextRangeAttribute)
        defer { if let marked { AXUIElementSetAttributeValue(box, kAXSelectedTextRangeAttribute as CFString, marked) } } // nothing stays selected that was not
        try ScopedClipboard.keeping { pb in
            let page = AXHelpers.str(box, kAXValueAttribute).isEmpty ? NSAttributedString() : try copied(pid, pb)
            let write: (NSAttributedString) throws -> Void = { try pasted($0, pid, pb, box) }
            if what == "add" { try write(RichTable.added(values, title: title, to: page)); out = ["rows": values] } else { out = try change(page, req, what, write: write) }
        }
        out["window"] = AXHelpers.str(win, kAXTitleAttribute)
        return out
    }

    private static func area(_ el: AXUIElement, depth: Int = 0) -> AXUIElement? {
        if AXHelpers.str(el, kAXRoleAttribute) == kAXTextAreaRole as String { return el }
        guard depth < 6, let kids = AXHelpers.attr(el, kAXChildrenAttribute) as? [AXUIElement] else { return nil }
        for k in kids { if let hit = area(k, depth: depth + 1) { return hit } }
        return nil
    }

    private static func press(_ pid: pid_t, _ spec: String) throws {
        _ = Front.bring(pid) // behind another app its menu is not up to date: three times "no cmd+a" with Maps or Safari in front (27 Dec 2026)
        // The app switches Copy on a moment after something is selected.
        guard ElectronText.poll(for: 1200, { KeyInput.pressMenuShortcut(pid: pid, spec: spec) }) else { throw NativeError.failed("the app has no \(spec) in its menu now") }
    }

    private static func copied(_ pid: pid_t, _ pb: NSPasteboard) throws -> NSAttributedString {
        try press(pid, "cmd+a")
        let before = pb.changeCount
        try press(pid, "cmd+c")
        guard ElectronText.poll(for: 1500, { pb.changeCount != before && pb.types?.isEmpty == false }) else { throw NativeError.failed("the page could not be read") }
        if let d = pb.data(forType: .rtfd), let page = NSAttributedString(rtfd: d, documentAttributes: nil) { return page }
        if let d = pb.data(forType: .rtf), let page = NSAttributedString(rtf: d, documentAttributes: nil) { return page }
        throw NativeError.failed("this page is plain text, which holds no table: Format > Make Rich Text first")
    }

    private static func pasted(_ page: NSAttributedString, _ pid: pid_t, _ pb: NSPasteboard, _ box: AXUIElement) throws {
        let whole = NSRange(location: 0, length: page.length), item = NSPasteboardItem()
        if page.containsAttachments, let d = page.rtfd(from: whole, documentAttributes: [:]) { item.setData(d, forType: .rtfd) }
        if let d = page.rtf(from: whole, documentAttributes: [:]) { item.setData(d, forType: .rtf) }
        ScopedClipboard.put(item, on: pb)
        try press(pid, "cmd+a")
        try press(pid, "cmd+v")
        func bare(_ s: String) -> String { s.filter { !$0.isWhitespace && $0 != "\u{fffc}" } }
        let want = bare(page.string)
        guard ElectronText.poll(for: 3000, { bare(AXHelpers.str(box, kAXValueAttribute)) == want }) else {
            _ = KeyInput.pressMenuShortcut(pid: pid, spec: "cmd+z")
            throw NativeError.failed("the page did not take the table; it is as it was")
        }
    }
}
