import ApplicationServices
import Foundation
import OSDNativeSupport

/// Brings the part of a page that is about some words onto the screen: the heading that has them, else the place where they stand most often.
/// "Scroll down to the part about Mars" went to the footnotes of the article by a jump and half a screen on trust (31 Dec 2026).
enum PagePart {
    static func show(pid: pid_t, words: String) -> [String: Any] {
        guard let win = AXHelpers.mainWindowElement(pid: pid), let page = AXSettle.webArea(win, depth: 0) else { return ["no": "page"] }
        let heads = search(page, "AXHeadingSearchKey", words, 12).filter { PartPick.says(title($0), words) }
        let hits = heads.isEmpty ? search(page, "AXStaticTextSearchKey", words, 120).filter { PartPick.says(AXHelpers.str($0, kAXValueAttribute), words) } : []
        // A list of contents, of links or of sources only mentions a thing; the text about it comes first.
        let told = hits.filter { !listed($0, until: page) }, all = told.isEmpty ? hits : told
        let spots = all.compactMap { AXHelpers.frame($0).map { Double($0.minY) } }
        guard let el = heads.first ?? (spots.count == all.count ? PartPick.densest(spots) : all.isEmpty ? nil : 0).map({ all[$0] }) else { return ["no": "words"] }
        let over = heads.isEmpty ? search(page, "AXHeadingSearchKey", nil, 1, before: el).first : el
        AXUIElementPerformAction(el, "AXScrollToVisible" as CFString)
        usleep(120_000)
        guard let at = AXHelpers.frame(el), let seen = AXHelpers.frame(win) else { return ["no": "place"] }
        return ["heading": over.map(title) ?? "", "under": heads.isEmpty, "times": all.count, "shown": at.midY > seen.minY && at.midY < seen.maxY]
    }

    private static func title(_ el: AXUIElement) -> String {
        for name in [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute] { let s = AXHelpers.str(el, name); if !s.isEmpty { return s } }
        return AXHelpers.children(el).map { AXHelpers.str($0, kAXValueAttribute) + AXHelpers.str($0, kAXTitleAttribute) }.joined(separator: " ")
    }

    private static func listed(_ el: AXUIElement, until page: AXUIElement) -> Bool {
        var at = el
        for _ in 0..<10 {
            guard let up = AXHelpers.attr(at, kAXParentAttribute), CFGetTypeID(up) == AXUIElementGetTypeID() else { return false }
            at = up as! AXUIElement
            if CFEqual(at, page) { return false }
            if AXHelpers.str(at, kAXRoleAttribute) == "AXList" || AXHelpers.str(at, kAXSubroleAttribute) == "AXLandmarkNavigation" { return true }
        }
        return false
    }

    private static func search(_ page: AXUIElement, _ key: String, _ words: String?, _ most: Int, before: AXUIElement? = nil) -> [AXUIElement] {
        var ask: [String: Any] = ["AXSearchKey": key, "AXDirection": before == nil ? "AXDirectionNext" : "AXDirectionPrevious", "AXResultsLimit": most, "AXImmediateDescendantsOnly": false, "AXVisibleOnly": false]
        if let words { ask["AXSearchText"] = words }
        if let before { ask["AXStartElement"] = before }
        return PageText.ask(page, "AXUIElementsForSearchPredicate", ask as CFDictionary) as? [AXUIElement] ?? []
    }
}
