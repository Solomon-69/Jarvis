import AppKit
import CoreGraphics
import OSDNativeSupport

/// The second and every further press or look of one step that sees and presses by itself (follow, watch, each): `known` in the request.
/// The first one checked the app, and the window is the one of the last picture. Nothing is asked of the app itself here: a page that is
/// busy answers each question late, and the full way asks some fifty of them (what lies there, what holds it, is it a text field).
extension Router {
    struct KnownPlace { let pid: pid_t; let bundleID: String; let window: WindowInfo; let size: CGSize }

    /// The window the request's pixels were measured on, from the window server alone; nil when the request has to go the full way.
    func knownPlace(_ req: [String: Any]) async throws -> KnownPlace? {
        guard req["known"] as? Bool == true, let id = intVal(req["window"]), let q = req["app"] as? String, let s = req["size"] as? [String: Any],
              let w = doubleVal(s["width"]), let h = doubleVal(s["height"]), w > 0, h > 0 else { return nil }
        try SessionProbe.check()
        guard let (window, pid) = AppResolver.window(id: CGWindowID(id)), let app = NSRunningApplication(processIdentifier: pid),
              KnownWindow.means(q, [app.bundleIdentifier, app.localizedName, app.bundleURL?.deletingPathExtension().lastPathComponent]) else { return nil }
        await ShareIndicator.shared.show(pid: pid, window: window.id, replace: false)
        return KnownPlace(pid: pid, bundleID: app.bundleIdentifier ?? q, window: window, size: CGSize(width: w, height: h))
    }

    /// A plain left click at a point of a known window. {full: true}: nothing was pressed, the caller goes the full way (another window of
    /// the app, a menu or a small box, lies over that place, or the window is gone).
    func knownClick(_ req: [String: Any]) async throws -> [String: Any] {
        guard let point = pointVal(req["target"]), let k = try await knownPlace(req) else { return ["full": true] }
        let at = WindowEventPoster.resolvePoints(pixelPoint: point, windowFrame: k.window.frame, frameSize: k.size).global
        guard !KnownWindow.covered(at, window: k.window.id, by: Self.ownWindows(pid: k.pid)) else { return ["full": true] }
        if stateLock.withLock({ clickedFrom[k.pid] == nil }) { noteClick(pid: k.pid) } // a window that one of these presses opens is still found
        ClickedField.set(pid: k.pid, nil); ClickedField.setHit(pid: k.pid, nil) // not looked up: typing goes by what has the focus
        try gestures.with(k.pid) {
            try PointerLocator.shared.click(pid: k.pid, windowID: k.window.id, windowFrame: k.window.frame, frameSize: k.size, point: point, button: "left", count: 1, holdMs: 22, flags: WindowEventPoster.modifierFlags(nil, bundleID: k.bundleID))
        }
        return [:]
    }

    /// The app's windows on the screen, the front one first.
    private static func ownWindows(pid: pid_t) -> [KnownWindow] {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return list.compactMap { w in
            guard w[kCGWindowOwnerPID as String] as? pid_t == pid, (w[kCGWindowAlpha as String] as? Double ?? 1) > 0, let id = w[kCGWindowNumber as String] as? UInt32,
                  let b = w[kCGWindowBounds as String] as? NSDictionary, let frame = CGRect(dictionaryRepresentation: b) else { return nil }
            return KnownWindow(id: id, frame: frame)
        }
    }
}

extension AppResolver {
    /// Window `id` and the process it belongs to; nil once it is gone.
    static func window(id: CGWindowID) -> (WindowInfo, pid_t)? {
        guard let entry = (CGWindowListCopyWindowInfo([.optionIncludingWindow], id) as? [[String: Any]])?.first,
              let pid = entry[kCGWindowOwnerPID as String] as? pid_t, let win = window(pid: pid, id: id) else { return nil }
        return (win, pid)
    }
}
