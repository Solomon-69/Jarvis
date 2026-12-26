import ApplicationServices
import Foundation
import OSDNativeSupport

// A pop-up or menu button in a background app. AXPress opens its menu, which then stays open until
// the request's reset closes it (MenuGuard), and the AX dump lists no menu items, so an agent could
// open such a menu but never pick from it (a chart's type pop-up in a format sidebar, a toolbar's
// overflow pop-up). Here the menu is opened, read and left within one click: with an option, the
// item it names (MenuPick) is pressed; without one, the items' titles come back and the menu is
// cancelled, so the next click can name one. Measured on a slide's chart-type pop-up (2026-12-18):
// open, read 28 items and press one in 87 ms, with the app in the background.
extension AXActions {
    static func opensMenu(_ el: AXUIElement) -> Bool {
        let role = AXHelpers.str(el, kAXRoleAttribute)
        return role == "AXPopUpButton" || role == "AXMenuButton"
    }

    /// nil when the element at `index` is no pop-up or menu button (or refused both actions): the
    /// caller goes on with a plain click. A press that opened no menu (a button that acts on press)
    /// answers [:], since it was the click.
    static func choose(pid: pid_t, index: Int, option: String?, store: AXStore) throws -> [String: Any]? {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        guard let el = store.element(pid: pid, index: index), opensMenu(el) else {
            if option != nil { throw NativeError.invalidArgs("option is for a pop-up or menu button; element \(index) is neither") }
            return nil
        }
        bringIntoView(el)
        let available = Set(AXHelpers.actions(el))
        let action = available.contains("AXPress") ? "AXPress" : "AXShowMenu"
        guard AXUIElementPerformAction(el, action as CFString) == .success else { return nil }
        MenuGuard.opened(el, pid: pid)
        // A pop-up button always opens a menu, a busy app only later: wait longer for one, and never
        // leave a late menu open (its loop would defer the app's Apple events).
        let popUp = AXHelpers.str(el, kAXRoleAttribute) == "AXPopUpButton"
        guard let menu = openMenu(of: el, tries: popUp ? (option == nil ? 30 : 80) : 20) else {
            if popUp {
                _ = MenuGuard.closeOpen(pid: pid)
                throw NativeError.failed("the pop-up's menu did not open; nothing was chosen. Name the choice in the same step, with option")
            }
            if let option { throw NativeError.notFound("element \(index) was pressed but opened no menu to choose \"\(option)\" from") }
            return [:]
        }
        let items = AXHelpers.children(menu).filter {
            AXHelpers.str($0, kAXRoleAttribute) == "AXMenuItem" && AXHelpers.bool($0, kAXEnabledAttribute) != false
        }
        let titles = items.map { AXHelpers.str($0, kAXTitleAttribute) }
        let shown = titles.filter { !$0.isEmpty }
        // Clock's plus says that it is a menu button and holds a menu with nothing in it, while its press opened a panel: closing that
        // "menu" closes the panel.
        if shown.isEmpty, option == nil { return [:] }
        guard let option else {
            _ = AXUIElementPerformAction(menu, kAXCancelAction as CFString)
            return ["menu": shown]
        }
        guard let i = MenuPick.index(of: option, in: titles) else {
            _ = AXUIElementPerformAction(menu, kAXCancelAction as CFString)
            throw NativeError.notFound("no single menu item matches \"\(option)\"; the menu holds: \(shown.joined(separator: " | "))")
        }
        guard AXUIElementPerformAction(items[i], kAXPressAction as CFString) == .success else {
            _ = AXUIElementPerformAction(menu, kAXCancelAction as CFString)
            throw NativeError.failed("the menu item \"\(titles[i])\" did not accept a press")
        }
        // A pressed item normally ends the menu; one still open keeps the app's menu loop running,
        // which defers every Apple event (seen: a document no longer opened). Close it, and report a
        // pop-up that does not show the item as not chosen.
        let closed = waitGone(of: el)
        if !closed { _ = AXUIElementPerformAction(menu, kAXCancelAction as CFString) }
        let shows = AXHelpers.str(el, kAXValueAttribute)
        if AXHelpers.str(el, kAXRoleAttribute) == "AXPopUpButton", !shows.isEmpty, MenuPick.index(of: titles[i], in: [shows]) == nil {
            throw NativeError.failed("pressed the menu item \"\(titles[i])\", but the pop-up still shows \"\(shows)\"\(closed ? "" : " and its menu stayed open (cancelled)"): nothing was chosen")
        }
        return ["chosen": titles[i]]
    }

    /// Whether the menu `el` opened has closed, waited for up to 1 s.
    private static func waitGone(of el: AXUIElement) -> Bool {
        for _ in 0..<40 {
            if menuBeside(el) == nil { return true }
            usleep(25_000)
        }
        return false
    }

    /// The menu `el` opened (its child), waited for `tries` x 25 ms.
    private static func openMenu(of el: AXUIElement, tries: Int) -> AXUIElement? {
        for _ in 0..<tries {
            if let m = menuBeside(el) { return m }
            usleep(25_000)
        }
        return nil
    }

    /// The menu `el` has open: its child, or the list of a web page, which hangs under nothing and is found by its window.
    private static func menuBeside(_ el: AXUIElement) -> AXUIElement? {
        if let m = AXHelpers.children(el).first(where: { AXHelpers.str($0, kAXRoleAttribute) == "AXMenu" }) { return m }
        var pid: pid_t = 0
        guard inWebPage(el), let button = AXHelpers.frame(el), AXUIElementGetPid(el, &pid) == .success else { return nil }
        let level = Int(CGWindowLevelForKey(.popUpMenuWindow))
        for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? [] {
            guard w[kCGWindowLayer as String] as? Int == level, let owner = w[kCGWindowOwnerPID as String] as? pid_t,
                  let b = (w[kCGWindowBounds as String] as? NSDictionary).flatMap({ CGRect(dictionaryRepresentation: $0) }),
                  b.insetBy(dx: -30, dy: -30).intersects(button) else { continue }
            var hit: AXUIElement?
            guard AXUIElementCopyElementAtPosition(AXUIElementCreateApplication(owner), Float(b.midX), Float(b.midY), &hit) == .success else { continue }
            var up = hit
            for _ in 0..<4 {
                guard let e = up else { break }
                if AXHelpers.str(e, kAXRoleAttribute) == "AXMenu" { return e }
                up = parent(e)
            }
        }
        return nil
    }

    /// The list of a web page that stands outside the part of the page on screen opens its menu somewhere else, or not at all (Safari, 26 Dec
    /// 2026: five of five in a long form): the page is scrolled to it first, and the press waits until it stands still.
    private static func bringIntoView(_ el: AXUIElement) {
        guard inWebPage(el), let seen = visiblePart(el), let at = AXHelpers.frame(el), !seen.insetBy(dx: 0, dy: 6).contains(CGPoint(x: at.midX, y: at.midY)) else { return }
        guard AXUIElementPerformAction(el, "AXScrollToVisible" as CFString) == .success else { return }
        var last = at
        for _ in 0..<20 {
            usleep(25_000)
            guard let now = AXHelpers.frame(el) else { return }
            if now == last, seen.contains(CGPoint(x: now.midX, y: now.midY)) { return }
            last = now
        }
    }

    /// The part of the screen the page of `el` is shown in: the scroll area around the outermost page, cut to its window.
    private static func visiblePart(_ el: AXUIElement) -> CGRect? {
        var up: AXUIElement? = el, part: CGRect?
        for _ in 0..<80 {
            guard let e = up else { break }
            let role = AXHelpers.str(e, kAXRoleAttribute)
            if role == "AXScrollArea" || role == "AXWindow", let f = AXHelpers.frame(e) { part = part.map { $0.intersection(f) } ?? f }
            if role == "AXWindow" { break }
            up = parent(e)
        }
        return part
    }

    private static func parent(_ el: AXUIElement) -> AXUIElement? { AXHelpers.attr(el, kAXParentAttribute).flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil } }

    private static func inWebPage(_ el: AXUIElement) -> Bool {
        var up: AXUIElement? = el
        for _ in 0..<60 {
            guard let e = up else { return false }
            if AXHelpers.str(e, kAXRoleAttribute) == "AXWebArea" { return true }
            up = parent(e)
        }
        return false
    }
}
