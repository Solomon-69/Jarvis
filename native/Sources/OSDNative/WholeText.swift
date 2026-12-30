import AppKit
import ApplicationServices
import Carbon
import OSDNativeSupport

/// A long text in one go, where the app allows it: twenty lines then take as long as one letter did. Into a native text box through
/// Accessibility; into a page, a code editor or a canvas by pasting, which such an app takes for real typing. The clipboard is put back as it
/// was, and clipboard keepers are told to leave it alone. Believed only when the box reads back every line, or, where a box cannot be read,
/// when the app really fetched the text. Never in a password box or a terminal.
enum WholeText {
    enum Result { case wrote(String), no, partly }
    private static let terminals = ["com.apple.Terminal", "com.googlecode.iterm2", "dev.warp.Warp-Stable", "net.kovidgoyal.kitty", "com.mitchellh.ghostty", "org.alacritty", "co.zeit.hyper"]
    /// Below this the keys are quick enough, and the clipboard is left in peace.
    private static let pasteFrom = 40

    static func write(app: ResolvedApp, text: String) throws -> Result {
        let id = NSRunningApplication(processIdentifier: app.pid)?.bundleIdentifier ?? ""
        guard AXIsProcessTrusted(), !terminals.contains(id) else { return .no }
        let electron = AppResolver.isElectron(pid: app.pid), tail = text.reversed().prefix { $0 == "\n" || $0 == "\r" }.count
        let body = String(text.dropLast(tail))
        guard !body.isEmpty else { return .no }
        AXHelpers.enableManualAccessibilityIfNeeded(pid: app.pid)
        var el = try TextInput.findEditableElement(pid: app.pid, isElectron: electron)
        if el == nil, !electron, TypingTarget.isProse(body) { el = try TextInput.awaitField(pid: app.pid) } // a new page is still coming up
        if let el {
            guard AXHelpers.str(el, kAXSubroleAttribute) != "AXSecureTextField" else { return .no }
            if body.contains(where: \.isNewline), AXHelpers.str(el, kAXRoleAttribute) != "AXTextArea", !isPage(el) { return .no } // one line only: Return means something there
        }
        let how = try land(app: app, el: el, body: body, electron: electron)
        if case .wrote = how, tail > 0 {
            try KeyInput.withTargetWindow(pid: app.pid) { win in
                for _ in 0..<tail { try KeyInput.postKey(pid: app.pid, keyCode: CGKeyCode(kVK_Return), chars: "\r", charsIgnoring: "\r", windowID: win) }
            }
        }
        return how
    }

    private static func land(app: ResolvedApp, el: AXUIElement?, body: String, electron: Bool) throws -> Result {
        if let el, !isPage(el), !electron, AXHelpers.str(el, kAXRoleAttribute) == "AXTextArea" {
            let before = AXHelpers.str(el, kAXValueAttribute)
            if TextInput.insertLanded(el, text: body) {
                return ElectronText.poll(for: 600, { holds(el, body) }) ? .wrote("the text box reads back every line") : AXHelpers.str(el, kAXValueAttribute) == before ? .no : .partly
            }
        }
        if electron, let el {
            _ = AXUIElementSetAttributeValue(el, kAXFocusedAttribute as CFString, kCFBooleanTrue)
            if ElectronText.write(el, body) { return .wrote("the text box reads back the same words") }
        }
        guard body.count > pasteFrom || body.contains(where: \.isNewline) else { return .no }
        return try paste(app: app, el: el, body: body)
    }

    /// Part of a page: it has the attributes of the web.
    private static func isPage(_ el: AXUIElement) -> Bool { AXHelpers.attr(el, "AXDOMClassList") != nil || AXHelpers.attr(el, "AXDOMIdentifier") != nil }

    private static func lines(_ s: String) -> [String] {
        ElectronText.bare(s).split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    private static func holds(_ el: AXUIElement, _ body: String) -> Bool {
        let now = ElectronText.bare(AXHelpers.str(el, kAXValueAttribute))
        return lines(body).allSatisfy { now.contains($0) }
    }

    private static func paste(app: ResolvedApp, el: AXUIElement?, body: String) throws -> Result {
        let before = el.flatMap { TextInput.readValue($0) }, box = Fetched(body)
        var out = Result.no
        try ScopedClipboard.withProvider(box) {
            // By the menu item Paste: Safari let every second posted Command-V fall under the table (26 Dec 2026). The key only where there is no such item.
            let byMenu = KeyInput.pressMenuShortcut(pid: app.pid, spec: "cmd+v")
            if !byMenu { try KeyInput.press(pid: app.pid, spec: "cmd+v", paceUs: 3_000) }
            guard ElectronText.poll(for: byMenu ? 2000 : 700, { box.fetched }) else { return }
            if let el, let before, ElectronText.poll(for: 300, { TextInput.readValue(el) != before }) {
                out = ElectronText.poll(for: 900, { holds(el, body) }) ? .wrote("the box reads back every line") : .partly
            } else {
                usleep(40_000)
                out = .wrote("the app took the text from the clipboard")
            }
        }
        return out
    }
}

/// Hands the text over only when an app asks for it, and so knows that it did.
final class Fetched: NSObject, NSPasteboardItemDataProvider, @unchecked Sendable {
    private let text: String, lock = NSLock()
    private var asked = false
    init(_ text: String) { self.text = text }
    var fetched: Bool { lock.withLock { asked } }

    func pasteboard(_ pasteboard: NSPasteboard?, item: NSPasteboardItem, provideDataForType type: NSPasteboard.PasteboardType) {
        guard type == .string else { return }
        item.setString(text, forType: .string)
        lock.withLock { asked = true }
    }
}
