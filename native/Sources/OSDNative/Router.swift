import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import OSDNativeSupport

final class Router {
    let axStore = AXStore()
    let stateLock = NSLock()
    private var lastFrameSize: [pid_t: CGSize] = [:]
    private var lastWindow: [pid_t: WindowInfo] = [:]
    /// The app's window ids just before its last click; the next request of that app adopts a
    /// window the click opened (Router+NewWindow).
    var clickedFrom: [pid_t: Set<CGWindowID>] = [:]
    /// Requests run concurrently (SocketServer): background key and text input share this gate, and
    /// briefly taking the front for an inactive Electron editor (ElectronFocus) holds it alone.
    let inputGate = InputGate()
    let gestures = GestureLocks()

    func handle(_ req: [String: Any]) async -> [String: Any] {
        let id = req["id"]
        guard let op = req["op"] as? String else {
            return fail(id: id, error: NativeError.invalidArgs("missing op"))
        }
        do {
            var payload = try await Halt.$began.withValue(Halt.now) { try await InputRoute.$requested.withValue(req["route"] as? String) { try await dispatch(op: op, req: req) } }
            payload["ok"] = true
            if let id { payload["id"] = id }
            return payload
        } catch {
            return fail(id: id, error: error)
        }
    }

    private func dispatch(op: String, req: [String: Any]) async throws -> [String: Any] {
        switch op {
        case "ping", "health":
            return [
                "accessibility": AXIsProcessTrusted(),
                "screenRecording": ScreenAccess.granted,
                "pid": ProcessInfo.processInfo.processIdentifier,
                "cachedWindows": WindowCache.shared.count,
                "liveVideo": await ShareIndicator.shared.videoCount,
                // "locked", "not-on-console" or "no-session" when observe and act would answer screen-locked.
                "session": SessionProbe.current()?.reason ?? "active",
            ]
        case "halt": return ["released": Halt.fire()]
        case "hold", "keydown", "keyup": return try heldOp(op, app: try await requireApp(req), req: req)
        case "reset":
            axStore.prune { NSRunningApplication(processIdentifier: $0) != nil }
            if let q = req["app"] as? String, !q.isEmpty {
                if let app = AppResolver.findRunning(q) {
                    MenuGuard.closeOpen(pid: app.pid)
                    clearFrameState(pid: app.pid)
                    await ShareIndicator.shared.clear(pid: app.pid)
                }
                return [:]
            }
            Set(axStore.pids() + MenuGuard.apps()).forEach { MenuGuard.closeOpen(pid: $0) }
            clearFrameState()
            await ShareIndicator.shared.clear()
            return [:]
        case "pid":
            guard let q = req["app"] as? String, !q.isEmpty else { throw NativeError.invalidArgs("missing app") }
            return ["pid": Int(AppResolver.findRunning(q)?.pid ?? 0)]
        case "quit":
            guard let q = req["app"] as? String, !q.isEmpty else { throw NativeError.invalidArgs("missing app") }
            let out = try await AppQuit.quit(q, timeoutMs: intVal(req["timeout_ms"]) ?? 5000)
            if let pid = out["pid"] as? Int, out["state"] as? String == "quit" {
                clearFrameState(pid: pid_t(pid))
                await ShareIndicator.shared.clear(pid: pid_t(pid))
            }
            return out
        case "ax":
            let app = try await requireApp(req)
            let snap = try await AXSettle.dump(app: app, store: axStore, quietMs: intVal(req["quiet_ms"]) ?? 0, maxMs: intVal(req["max_ms"]) ?? 1500, before: req["before"] as? String)
            return ["text": snap.text, "capture_id": snap.captureId, "settled_ms": snap.ms]
        case "menus":
            let app = try await requireApp(req)
            return ["items": AppMenus.list(pid: app.pid), "name": app.name]
        case "menu":
            let app = try await requireApp(req)
            guard let path = req["path"] as? [String], !path.isEmpty else { throw NativeError.invalidArgs("menu needs a path of titles") }
            return try AppMenus.press(pid: app.pid, path: path)
        case "frame":
            guard ScreenAccess.granted else { throw NativeError.permission("screen-recording") }
            let app = try await requireApp(req)
            let win = try requireWindow(app)
            if (req["stream"] as? Bool) == true { return try await StreamPull.pull(app: app, window: win, req: req) }
            if (req["live"] as? Bool) == true { return try await liveFrame(app, win, req) }
            let cap = try await FrameCapture.capture(pid: app.pid, window: win, maxWidth: intVal(req["max_width"]), format: (req["format"] as? String) ?? "png", quality: (req["quality"] as? Double) ?? 0.75)
            recordFrame(pid: app.pid, size: CGSize(width: cap.width, height: cap.height), window: cap.window)
            await ShareIndicator.shared.show(pid: app.pid, window: cap.window.id, replace: true)
            var out: [String: Any] = [
                "png": cap.pngBase64,
                "width": cap.width,
                "height": cap.height,
                "scale": cap.scale,
                "window": windowDict(cap.window),
            ]
            if (req["ocr"] as? Bool) == true { out["text"] = try TextRecognizer.recognize(cap.image) }
            if let area = (req["figures"] as? [NSNumber])?.map(\.doubleValue), area.count >= 4 {
                out["png"] = ""; out["text"] = try stride(from: 0, to: area.count - 3, by: 4).flatMap { try TextRecognizer.figures(cap.image, Array(area[$0..<($0 + 4)])) }
            }
            return out
        case "hash":
            guard ScreenAccess.granted else { throw NativeError.permission("screen-recording") }
            let app = try await requireApp(req)
            let win = try requireWindow(app)
            let h = try await FrameCapture.hash(pid: app.pid, window: win)
            return ["hash": h]
        case "maycontrol":
            guard let app = req["target"] as? String else { throw NativeError.invalidArgs("maycontrol needs a target") }
            return ["state": await MayControl.state(app, ask: req["ask"] as? Bool ?? false)]
        case "place":
            let app = try await requireApp(req)
            return try await MainActor.run { try Desk.place(pid: app.pid, where: req["place"] as? String ?? "", window: req["window"] as? Int, at: (req["x"] as? Double).flatMap { x in (req["y"] as? Double).map { CGPoint(x: x, y: $0) } }) }
        case "restore": return try await MainActor.run { try Desk.restore(pid: NSWorkspace.shared.frontmostApplication?.processIdentifier) }
        case "screencolour": return try await ScreenColour.flip(req["part"] as? String ?? "", want: req["want"] as? Bool)
        case "sounddevice": return try Devices.sound(input: req["input"] as? Bool ?? false, to: req["to"] as? String)
        case "displayscale": return try Devices.scale(step: intVal(req["step"]) ?? 0, width: intVal(req["width"]))
        case "slider": return try await Slider.move(pid: try await requireApp(req).pid, index: intVal(req["element"]) ?? -1, percent: req["percent"] as? Double, value: req["value"] as? Double, store: axStore)
        case "tidy": guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
            let apps = req["apps"] as? [String] ?? [], placed = req["placed"] as? [String: [Double]] ?? [:]
            return await Tidy.run(apps: Array(apps.prefix(3)), placed: placed, newest: req["newest"] as? String, force: req["force"] as? Bool ?? false)
        case "showfolder": return await DockRoom.show(folder: req["path"] as? String ?? "")
        case "spaces": return try await Spaces.run(req["do"] as? String ?? "")
        case "control":
            let part = req["part"] as? String ?? ""
            if let choice = req["choose"] as? String { return try await ControlCentre.choose(part, choice, on: req["want"] as? Bool) }
            if let to = req["to"] as? Double { return try await ControlCentre.slide(part, to: to) }
            return try await ControlCentre.flip(part, want: req["want"] as? Bool)
        case "webbutton": return WebButton.press(pid: try await requireApp(req).pid, names: Set((req["names"] as? [String] ?? []).map { $0.lowercased() }))
        case "controlparts": return try await ControlCentre.parts(req["part"] as? String ?? "")
        case "menubar":
            guard let name = req["name"] as? String, !name.isEmpty else { return try MenuBarIcons.list() }
            return try await MenuBarIcons.use(name, choose: req["choose"] as? String, want: req["want"] as? Bool, keep: req["keep"] as? Bool ?? false)
        case "closewindows": return Spaces.closeWindows(req["app"] as? String ?? "", title: req["title"] as? String ?? "")
        case "dockmenu": return try await Spaces.dockMenu(req["name"] as? String ?? "")
        case "owners": return Spaces.owners()
        case "shows": return ["shows": try Spaces.shows(req["what"] as? String ?? "")]
        case "nextwindow": return try Desk.nextWindow(pid: try await requireApp(req).pid)
        case "systemkey":
            try Desk.systemKey(code: intVal(req["code"]) ?? -1, mods: req["mods"] as? [String] ?? [])
            return [:]
        case "replace":
            let app = try await requireApp(req)
            return try ReplaceText.run(pid: app.pid, find: req["find"] as? String ?? "", with: req["with"] as? String ?? "")
        case "brightness": return try Desk.brightness(by: req["step"] as? Double ?? 0)
        case "menuicon":
            // Only looking: an app that is not there yet is not started (that takes seconds), the caller looks again.
            if req["press"] as? Bool == false {
                guard let app = AppResolver.findRunning(req["app"] as? String ?? "") else { throw NativeError.failed("this app is not open") }
                return try Desk.menuIcon(pid: app.pid, press: false)
            }
            return try Desk.menuIcon(pid: try await requireApp(req).pid, press: true)
        case "mediakey":
            try Desk.mediaKey(req["key"] as? String ?? "")
            return [:]
        case "trash":
            guard let path = req["path"] as? String, path.hasPrefix("/") else { throw NativeError.invalidArgs("trash needs a full path") }
            return try Desk.trash(path: path)
        case "film":
            guard let path = req["path"] as? String, let times = req["times"] as? [Double] else { throw NativeError.invalidArgs("film needs a path and times") }
            return try await Film.read(path: path, times: times, side: intVal(req["side"]) ?? 320, sheet: intVal(req["columns"]))
        case "windows": return ["windows": WindowList.onScreen()]
        case "window":
            let app = try await requireApp(req)
            let win = try requireWindow(app)
            return [
                "x": Double(win.frame.origin.x),
                "y": Double(win.frame.origin.y),
                "width": Double(win.frame.width),
                "height": Double(win.frame.height),
                "windowId": Int(win.id), "title": AXHelpers.titles(pid: app.pid), // every window's, the front one first
            ]
        case "element":
            let app = try await requireApp(req)
            if let idx = try resolveIndex(req["index"], pid: app.pid, reqCaptureId: req["capture_id"] as? String) {
                let pt = try AXActions.centre(pid: app.pid, index: idx, store: axStore)
                guard let f = axStore.element(pid: app.pid, index: idx).flatMap(AXHelpers.frame) else { return ["x": pt.x, "y": pt.y, "label": pt.label] }
                let url = (axStore.element(pid: app.pid, index: idx).flatMap { AXHelpers.attr($0, "AXURL") } as? URL)?.absoluteString // a link says where it leads
                return ["x": pt.x, "y": pt.y, "label": pt.label, "left": Double(f.minX), "top": Double(f.minY), "width": Double(f.width), "height": Double(f.height), "url": url ?? ""]
            }
            if let want = req["want"] as? [String: Any] {
                let pt = try AXActions.centre(pid: app.pid, wantID: want["id"] as? String, wantText: want["text"] as? String, store: axStore)
                return ["x": pt.x, "y": pt.y, "label": pt.label]
            }
            throw NativeError.invalidArgs("element requires index or want")
        case "probe": return try await probeOp(req)
        case "subject": return ActionProbe.subject(pid: try await AppResolver.resolve(req["app"] as? String ?? "").pid)
        case "draw":
            let app = try await AppResolver.resolve(req["app"] as? String ?? "")
            let lines = (req["lines"] as? [[Any]] ?? []).map { $0.compactMap(pointVal) }
            let r = await Task.detached(priority: .userInitiated) { Pen.draw(lines, pid: app.pid) }.value
            return ["lines": r.lines, "segments": r.segments, "stopped": r.stopped ?? ""]
        case "tap":
            let app = try await AppResolver.resolve(req["app"] as? String ?? "")
            guard let p = pointVal(req["point"]) else { throw NativeError.invalidArgs("point") }
            return ["tapped": Pen.tap(p, pid: app.pid)]
        case "popups": return ["popups": PopupWatcher.shared.list(app: AppResolver.findRunning(req["app"] as? String ?? "")?.pid, banners: req["banners"] as? Bool ?? false, onlySystem: req["system"] as? Bool ?? false)]
        case "page": return AppResolver.findRunning(req["app"] as? String ?? "").flatMap { PageKeys.page(pid: $0.pid) } ?? [:]
        case "go":
            guard let app = AppResolver.findRunning(req["app"] as? String ?? ""), let url = req["url"] as? String, url.hasPrefix("http") else { throw NativeError.invalidArgs("app and url") }
            return ["went": try inputGate.shared { BrowserGo.go(pid: app.pid, url: url, newTab: req["new_tab"] as? Bool ?? true, show: req["show"] as? Bool ?? true) }]
        case "fullscreen": return Front.fullScreen(try await requireApp(req).pid, on: req["toggle"] as? Bool == true ? nil : req["on"] as? Bool ?? true)
        case "notification_center": return ["yes": PopupWatcher.center(open: req["open"] as? Bool ?? true)]
        case "popup_press": return PopupWatcher.shared.press(id: req["popup"] as? String ?? "", button: req["button"] as? String ?? "")
        case "watch": return try await watchOp(req)
        case "watch_stop": Watch.stop(try await requireApp(req).pid); return [:]
        case "like", "like_next": return try await likeOp(req, next: req["op"] as? String == "like_next")
        case "click":
            return try await clickOp(req)
        case "drag":
            return try await dragOp(req)
        case "scroll":
            return try await scrollOp(req)
        case "type":
            let app = try await requireApp(req)
            guard let text = req["text"] as? String else {
                throw NativeError.invalidArgs("type requires text")
            }
            let typed: [String: Any]? = try inputGate.shared { try gestures.with(app.pid) { () throws -> [String: Any]? in
                let prevFront = NSWorkspace.shared.frontmostApplication
                let beforeSnap = windowSnapshot(pid: app.pid)
                do {
                    try TextInput.type(pid: app.pid, text: text)
                } catch NativeError.needsFocus where AppResolver.isElectron(pid: app.pid) {
                    return nil
                }
                return handleFocusAfterInput(prev: prevFront, targetPID: app.pid, before: beforeSnap, waitMs: 60, allowNewPanel: false)
            } }
            if let typed { return typed }
            return try inputGate.exclusive { try ElectronFocus.typeWithBriefFocus(app: app, text: text) }
        case "write":
            return try writeOp(app: try await requireApp(req), text: req["text"] as? String ?? "")
        case "typetarget":
            return try await typeTargetOp(req)
        case "key":
            return try keyOp(app: try await requireApp(req), req: req)
        case "keys":
            return try keysOp(app: try await requireApp(req), req: req)
        default:
            if let r = try await newerOp(op, req) { return r }
            throw NativeError.invalidArgs("unknown op: \(op)")
        }
    }

    func requireApp(_ req: [String: Any]) async throws -> ResolvedApp {
        guard let q = req["app"] as? String, !q.isEmpty else {
            throw NativeError.invalidArgs("missing app")
        }
        // Locked screen: AX answers a meaningless tree and capture shows nothing; refuse before resolving
        // (or launching) the app.
        try SessionProbe.check()
        let app = try await AppResolver.resolve(q)
        try Answering.check(app)
        adoptOpenedWindow(pid: app.pid)
        await ShareIndicator.shared.show(pid: app.pid, window: AppResolver.mainWindow(pid: app.pid)?.id, replace: false)
        return app
    }

    private func requireWindow(_ app: ResolvedApp) throws -> WindowInfo {
        guard let win = AppResolver.mainWindow(pid: app.pid) else {
            throw NativeError.notFound("no window for \(app.name)")
        }
        return win
    }

    private func clearFrameState() { stateLock.withLock { lastFrameSize.removeAll(); lastWindow.removeAll() }; WindowCache.shared.clear() }
    private func clearFrameState(pid: pid_t) { stateLock.withLock { lastFrameSize[pid] = nil; lastWindow[pid] = nil }; WindowCache.shared.clear(pid: pid) }
    private func recordFrame(pid: pid_t, size: CGSize, window: WindowInfo) {
        stateLock.withLock { lastFrameSize[pid] = size; lastWindow[pid] = window }
    }

    // The window the request's pixels were measured on (AppResolver.measuredWindow).
    func windowAndSize(_ app: ResolvedApp, _ req: [String: Any]) throws -> (WindowInfo, CGSize) {
        let s = req["size"] as? [String: Any]
        let size = doubleVal(s?["width"]).flatMap { w in doubleVal(s?["height"]).map { CGSize(width: w, height: $0) } }
        let last = stateLock.withLock { lastWindow[app.pid].flatMap { w in lastFrameSize[app.pid].map { (w, $0) } } }
        return try AppResolver.measuredWindow(pid: app.pid, name: app.name, id: intVal(req["window"]), size: size, last: last)
    }

    private func windowDict(_ w: WindowInfo) -> [String: Any] {
        [
            "x": Double(w.frame.origin.x),
            "y": Double(w.frame.origin.y),
            "width": Double(w.frame.width),
            "height": Double(w.frame.height),
            "id": Int(w.id),
        ]
    }
    func resolveIndex(_ raw: Any?, pid: pid_t, reqCaptureId: String?) throws -> Int? {
        if let s = raw as? String, let tok = CaptureToken.parse(s) {
            if let reqCaptureId, reqCaptureId != tok.captureId {
                throw NativeError.invalidArgs("capture_id \(reqCaptureId) conflicts with token \(s)")
            }
            try axStore.verifyCapture(pid: pid, expected: tok.captureId)
            return tok.index
        }
        if let idx = intVal(raw) {
            if let reqCaptureId { try axStore.verifyCapture(pid: pid, expected: reqCaptureId) }
            return idx
        }
        return nil
    }
    private func fail(id: Any?, error: Error) -> [String: Any] {
        var out: [String: Any] = ["ok": false, "error": error.localizedDescription]
        if let code = (error as? NativeError)?.code { out["code"] = code }
        if let id { out["id"] = id }
        return out
    }
}
