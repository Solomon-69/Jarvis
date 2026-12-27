import ApplicationServices
import Foundation

/// All the words of the page a browser shows, also those far below. The tree of the window stops at 1200 elements, which in a long article is before
/// the half: "how long can an otter hold its breath" was looked for on three pages that all said it (27 Dec 2026).
enum PageText {
    private static let most = 600_000

    static func text(pid: pid_t) -> String? {
        guard let win = AXHelpers.mainWindowElement(pid: pid), let page = AXSettle.webArea(win, depth: 0),
              let from = AXHelpers.attr(page, "AXStartTextMarker"), let to = AXHelpers.attr(page, "AXEndTextMarker"),
              let range = ask(page, "AXTextMarkerRangeForUnorderedTextMarkers", [from, to] as CFArray),
              let words = ask(page, "AXStringForTextMarkerRange", range) as? String else { return nil }
        return String(words.prefix(most))
    }

    private static func ask(_ el: AXUIElement, _ name: String, _ value: CFTypeRef) -> CFTypeRef? {
        var got: CFTypeRef?
        return AXUIElementCopyParameterizedAttributeValue(el, name as CFString, value, &got) == .success ? got : nil
    }
}
