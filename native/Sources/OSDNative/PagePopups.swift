// A web page puts its cookie question or offer last, so on a long page it lies beyond the elements AXTree reads: the thing that covers the
// whole page was the one thing nobody saw. When a page is cut short, its last parts are searched for dialogs, frames and banners.
import ApplicationServices
import Foundation

enum PagePopups {
    /// Elements read on top of AXTree's own limit for what is found here.
    static let room = 300
    private static let looks = 400, lastOnes = 14, deep = 7
    private static let popup: Set<String> = ["AXApplicationDialog", "AXApplicationAlertDialog", "AXApplicationAlert", "AXDialog"]

    /// The dialogs, frames and labelled regions among the last parts of the page that were not read (`seen`), in page order.
    static func late(in page: AXUIElement, seen: [AXUIElement]) -> [AXUIElement] {
        let known = Set(seen.map { CFHash($0) })
        var found: [AXUIElement] = [], next: [(AXUIElement, Int)] = [(page, 0)], looked = 0
        while !next.isEmpty, looked < looks, found.count < 4 {
            let (el, level) = next.removeFirst()
            looked += 1
            let role = AXHelpers.str(el, kAXRoleAttribute), sub = AXHelpers.str(el, kAXSubroleAttribute)
            if level > 0, popup.contains(sub) || role == "AXWebArea" || (sub == "AXLandmarkRegion" && level <= 4 && !known.contains(CFHash(el))) {
                if !known.contains(CFHash(el)) { found.append(el) }
                continue
            }
            guard level < deep else { continue }
            for child in AXHelpers.children(el).suffix(lastOnes) { next.append((child, level + 1)) }
        }
        return found
    }
}
