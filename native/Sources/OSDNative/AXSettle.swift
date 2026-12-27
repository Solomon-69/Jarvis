import ApplicationServices
import CryptoKit
import Foundation

/// Reads an app once its window has come to rest, in place of a fixed pause: it looks again about every 40 ms and goes on after
/// `quietMs` without a change, at the latest after `maxMs`. An app that has shown no change at all yet is given a little longer, since
/// a press can take a moment to show, and a web page that says it is still loading is waited for.
enum AXSettle {
    static let stepMs = 40
    static let firstChangeMs = 320
    /// Some apps take seconds to hand over their window (Maps: 2 to 9 s). Such a read has already watched the window for that long:
    /// reading it again only to see it at rest doubled the wait, up to 30 s for one look (measured 27 Dec 2026).
    static let slowReadMs = 900

    /// `before` is the mark (`mark(of:)`) of the text the caller last saw: a text unlike it has already changed.
    static func dump(app: ResolvedApp, store: AXStore, quietMs: Int, maxMs: Int, before: String?) async throws -> (text: String, captureId: String, ms: Int) {
        let t0 = DispatchTime.now().uptimeNanoseconds
        func passed() -> Int { Int((DispatchTime.now().uptimeNanoseconds - t0) / 1_000_000) }
        var snap = try AXTree.dump(app: app, store: store)
        guard quietMs > 0 else { return (snap.text, snap.captureId, 0) }
        var changed = before.map { $0 != mark(of: snap.text) } ?? true
        var since = passed()
        if since >= slowReadMs, changed, !loading(pid: app.pid) { return (snap.text, snap.captureId, since) }
        while passed() < maxMs {
            try? await Task.sleep(nanoseconds: UInt64(stepMs) * 1_000_000)
            let began = passed()
            // A window that closes under the read (a sheet, a dialog) is a change, and the next read finds the one behind it.
            guard let next = try? AXTree.dump(app: app, store: store) else { since = passed(); changed = true; continue }
            if next.text != snap.text { changed = true; since = passed() }
            snap = next
            if changed, passed() - began >= slowReadMs, !loading(pid: app.pid) { break }
            let calm = passed() - since
            if calm >= (changed ? quietMs : max(quietMs, firstChangeMs)) && !loading(pid: app.pid) { break }
        }
        return (snap.text, snap.captureId, passed())
    }

    static func mark(of text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
    }

    /// Whether the page in the app's window says it is still loading (Safari's toolbar shows it as its web area's state).
    private static func loading(pid: pid_t) -> Bool {
        guard let win = AXHelpers.mainWindowElement(pid: pid), let area = webArea(win, depth: 0) else { return false }
        return AXHelpers.bool(area, "AXLoaded") == false
    }

    /// The page of a browser window. With many tabs, or a side bar, it sits further down than the quick look goes.
    static func webArea(_ win: AXUIElement, depth: Int) -> AXUIElement? {
        if let hit = near(win, depth: depth) { return hit }
        var line = [win], seen = 0
        while !line.isEmpty, seen < 500 {
            let el = line.removeFirst(), role = AXHelpers.str(el, kAXRoleAttribute)
            seen += 1
            if role == "AXWebArea" { return el }
            if !["AXToolbar", "AXButton", "AXRadioButton", "AXStaticText", "AXImage", "AXTextField", "AXMenuButton"].contains(role) { line += AXHelpers.children(el) }
        }
        return nil
    }

    private static func near(_ el: AXUIElement, depth: Int) -> AXUIElement? {
        if AXHelpers.str(el, kAXRoleAttribute) == "AXWebArea" { return el }
        if depth > 7 { return nil }
        for child in AXHelpers.children(el).prefix(12) { if let hit = near(child, depth: depth + 1) { return hit } }
        return nil
    }
}
