// The pointer ops: click, drag and scroll, on an element index or a point of the last frame.
import AppKit
import CoreGraphics
import Foundation
import OSDNativeSupport

extension Router {
    func clickOp(_ req: [String: Any]) async throws -> [String: Any] {
        if req["known"] as? Bool == true { return try await knownClick(req) }
        let app = try await requireApp(req)
        let button = (req["button"] as? String) ?? "left"
        let count = intVal(req["count"]) ?? 1
        let holdMs = min(max(intVal(req["hold_ms"]) ?? 22, 0), 5000)
        let mods = req["modifiers"] as? [String]
        noteClick(pid: app.pid); noteClickedField(app, req)
        return try gestures.with(app.pid) { () throws -> [String: Any] in
            if let idx = try resolveIndex(req["target"], pid: app.pid, reqCaptureId: req["capture_id"] as? String) {
                // A pop-up or menu button: its menu is read, or the option chosen, in this click.
                if button == "left", count == 1, let r = try AXActions.choose(pid: app.pid, index: idx, option: req["option"] as? String, store: axStore) { return r }
                if try AXActions.clickElement(pid: app.pid, index: idx, button: button, count: count, store: axStore) {
                    return [:]
                }
                let pt = try AXActions.centre(pid: app.pid, index: idx, store: axStore)
                let (win, size) = try elementWindow(app.pid, idx) ?? windowAndSize(app, req)
                let local = toFramePixels(global: CGPoint(x: pt.x, y: pt.y), windowFrame: win.frame, frameSize: size)
                try PointerLocator.shared.click(pid: app.pid, windowID: win.id, windowFrame: win.frame, frameSize: size, point: local, button: button, count: count, holdMs: holdMs, flags: WindowEventPoster.modifierFlags(mods ?? [], bundleID: app.bundleID))
                return [:]
            }
            if let pt = pointVal(req["target"]) {
                let (win, size) = try windowAndSize(app, req)
                if button == "left", count == 1, OpenMenu.click(pid: app.pid, at: WindowEventPoster.resolvePoints(pixelPoint: pt, windowFrame: win.frame, frameSize: size).global) { return [:] }
                try PointerLocator.shared.click(pid: app.pid, windowID: win.id, windowFrame: win.frame, frameSize: size, point: pt, button: button, count: count, holdMs: holdMs, flags: WindowEventPoster.modifierFlags(mods, bundleID: app.bundleID))
                return [:]
            }
            throw NativeError.invalidArgs("click target must be an element index or [x, y]")
        }
    }

    func dragOp(_ req: [String: Any]) async throws -> [String: Any] {
        let app = try await requireApp(req)
        guard let from = pointVal(req["from"]), let to = pointVal(req["to"]) else {
            throw NativeError.invalidArgs("drag requires from [x, y] and to [x, y]")
        }
        let (win, size) = try windowAndSize(app, req)
        try gestures.with(app.pid) {
            try PointerLocator.shared.drag(pid: app.pid, windowID: win.id, windowFrame: win.frame, frameSize: size, from: from, to: to, flags: WindowEventPoster.modifierFlags(req["modifiers"] as? [String], bundleID: app.bundleID), ease: req["ease"] as? Bool ?? false)
        }
        return [:]
    }

    func scrollOp(_ req: [String: Any]) async throws -> [String: Any] {
        let app = try await requireApp(req)
        let direction = (req["direction"] as? String) ?? "down"
        let pages = doubleVal(req["pages"]) ?? 1.0
        return try gestures.with(app.pid) { () throws -> [String: Any] in
            if let idx = try resolveIndex(req["target"], pid: app.pid, reqCaptureId: req["capture_id"] as? String) {
                if try AXActions.scrollElement(pid: app.pid, index: idx, direction: direction, pages: pages, store: axStore) {
                    return [:]
                }
                let pt = try AXActions.centre(pid: app.pid, index: idx, store: axStore)
                let (win, size) = try elementWindow(app.pid, idx) ?? windowAndSize(app, req)
                let local = toFramePixels(global: CGPoint(x: pt.x, y: pt.y), windowFrame: win.frame, frameSize: size)
                try PointerLocator.shared.scroll(pid: app.pid, windowID: win.id, windowFrame: win.frame, frameSize: size, point: local, direction: direction, pages: pages)
                return [:]
            }
            // Without a place: over the main part of the window, a little right of its middle, past a sidebar or a list.
            let whole = req["target"] == nil || req["target"] is NSNull
            if whole || pointVal(req["target"]) != nil {
                let (win, size) = try windowAndSize(app, req)
                let pt = pointVal(req["target"]) ?? CGPoint(x: size.width * 0.6, y: size.height * 0.55)
                try PointerLocator.shared.scroll(pid: app.pid, windowID: win.id, windowFrame: win.frame, frameSize: size, point: pt, direction: direction, pages: pages)
                return [:]
            }
            throw NativeError.invalidArgs("scroll target must be an element index or [x, y]")
        }
    }

    // The window an indexed element sits in (AppResolver.elementWindow), for its pointer fallback.
    private func elementWindow(_ pid: pid_t, _ idx: Int) -> (WindowInfo, CGSize)? {
        axStore.element(pid: pid, index: idx).flatMap { AppResolver.elementWindow(pid: pid, element: $0) }
    }

    private func toFramePixels(global: CGPoint, windowFrame: CGRect, frameSize: CGSize) -> CGPoint {
        let sx = windowFrame.width > 0 ? frameSize.width / windowFrame.width : 1
        let sy = windowFrame.height > 0 ? frameSize.height / windowFrame.height : 1
        return CGPoint(x: (global.x - windowFrame.minX) * sx, y: (global.y - windowFrame.minY) * sy)
    }
}
