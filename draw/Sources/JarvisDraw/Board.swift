// One Excalidraw board in a window of its own. Its page is private (nothing is kept, no shared room) and larger than the window: the tools lie
// past the window's edge, so what people see is the empty white board and the drawing on it.
// The strokes are mouse events given to this window alone: the Mac's own pointer stays free and no other app can be hit.
import AppKit
import WebKit

final class Pane: NSWindow {
    override var isKeyWindow: Bool { true } // the page takes strokes and letters only in a window that is in use
    override var isMainWindow: Bool { true }
    override var canBecomeKey: Bool { true }
    override func noResponder(for event: Selector) {} // a letter the page has no use for comes back here; the Mac would play its alert sound
}

/// What people click and type goes to the window, never into the drawing: they can move it by any place, and nothing in it can be spoiled.
private final class Cover: NSView {
    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { true }
    /// The drawing is finished and handed over: clicks reach Excalidraw itself.
    var through = false
    override func hitTest(_ point: NSPoint) -> NSView? { through ? super.hitTest(point) : super.hitTest(point) == nil ? nil : self }
    override func mouseDown(with event: NSEvent) { window?.performDrag(with: event) }
}

final class Board: NSObject, NSWindowDelegate, WKNavigationDelegate {
    /// How far the page reaches past the window: left (the tools' panel and the colours that open beside it), top (the tools), right and bottom (zoom, help).
    static let past = NSEdgeInsets(top: 116, left: 460, bottom: 70, right: 60)
    private static let address = URL(string: "https://excalidraw.com")!
    private static let theApp = "(()=>{let n=document.querySelector('.excalidraw');const k=Object.keys(n).find(x=>x.startsWith('__reactFiber'));let f=n[k];while(f&&!(f.stateNode&&f.stateNode.scene))f=f.return;return f.stateNode})()"

    let window: Pane, page: WKWebView, arrow: Arrow
    /// The board as it was made, shown as one piece that grows and shrinks with the window: the window is resized, zoomed and made full screen
    /// like any other, and the drawing keeps its shape, also while it is drawn (Solomon, 31 Dec 2026).
    private let stage: Cover, made: CGSize, home: NSRect
    /// Handed over: Excalidraw as it is, with its tools, and every part of the drawing can be taken, moved and changed by hand.
    private(set) var free = false
    /// How much of Excalidraw's own tools is in view while Jarvis draws: so far to the left of the board and above it.
    var tools = CGSize.zero { didSet { DispatchQueue.main.async { self.fit() } } }
    private let turn = NSLock()
    private var began: (x: String, y: String)?
    /// Where the drawing is kept, without its ending: what was changed by hand is written there again when the window closes.
    var file: String?
    private var following = false
    private var leaving = false
    var closed: () -> Void = {}
    private let blank = NSView()
    private var presses = 1
    private var places: [String: CGPoint] = [:]
    /// Seconds spent on each kind of step, for the log.
    private(set) var spent: [String: Double] = [:]
    private var still: NSView?
    private(set) var missed: Set<String> = []
    private func timed<T>(_ what: String, _ work: () -> T) -> T {
        let from = Date()
        defer { spent[what, default: 0] += Date().timeIntervalSince(from) }
        return work()
    }

    init(frame: NSRect, hidden: Bool, paint: PointerPaint, tools: CGSize = .zero) {
        let setup = WKWebViewConfiguration()
        setup.websiteDataStore = .nonPersistent()
        setup.userContentController.addUserScript(WKUserScript(source: Self.calmer, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        setup.userContentController.addUserScript(WKUserScript(source: Self.dressed(Welcome.style(past: Self.past.left, strip: tools.width)), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        setup.applicationNameForUserAgent = "Version/27.0 Safari/605.1.15"
        window = Pane(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        let size = frame.size, p = Self.past, cover = Cover(frame: NSRect(origin: .zero, size: size))
        page = WKWebView(frame: NSRect(x: -p.left, y: -p.top, width: size.width + p.left + p.right, height: max(980, size.height + p.top + p.bottom)), configuration: setup)
        made = size
        home = page.frame
        stage = Cover(frame: cover.bounds)
        arrow = Arrow(frame: cover.bounds, paint: paint)
        super.init()
        window.collectionBehavior = [.fullScreenPrimary]
        window.contentMinSize = NSSize(width: 320, height: 240)
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.title = "Drawing"
        window.isReleasedWhenClosed = false
        window.backgroundColor = .white
        window.appearance = NSAppearance(named: .aqua)
        window.delegate = self
        cover.wantsLayer = true
        cover.layer?.backgroundColor = .white
        stage.wantsLayer = true
        stage.layer?.masksToBounds = true
        blank.frame = stage.bounds
        blank.wantsLayer = true
        blank.layer?.backgroundColor = .white
        [page, blank, arrow].forEach(stage.addSubview)
        cover.addSubview(stage)
        window.contentView = cover
        // For a test: "2,900,600;6,1470,832" gives the window that size after so many seconds.
        for step in (ProcessInfo.processInfo.environment["JARVIS_BOARD_RESIZE"] ?? "").split(separator: ";") {
            let v = step.split(separator: ",").compactMap { Double($0) }
            guard v.count == 3 else { continue }
            DispatchQueue.main.asyncAfter(deadline: .now() + v[0]) { [window] in
                var f = window.frame
                f.origin.y += f.height - v[2]
                f.size = NSSize(width: v[1], height: v[2])
                window.setFrame(f, display: true)
            }
        }
        // The page goes on at full speed when other windows lie over it.
        let s = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
        if page.responds(to: s) {
            typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void
            unsafeBitCast(page.method(for: s), to: F.self)(page, s, false)
        }
        // Nothing behind the round corners: a white sheet there showed as white corners and bars round the board (Solomon, 31 Dec 2026).
        if hidden { window.order(.below, relativeTo: 0) } else { window.orderFrontRegardless() }
        page.navigationDelegate = self
        page.load(URLRequest(url: Self.address))
    }

    /// Why the page did not come, once asking again did not help either. Without it a Mac with no internet waited 25 seconds for nothing (1 Jan 2027).
    private(set) var missing: String?
    private var asked = 1
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        guard asked < 3 else { missing = error.localizedDescription; return }
        asked += 1
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [self] in page.load(URLRequest(url: Self.address)) }
    }

    /// Command W closes the window like its red button. That needs a menu, and to be the app in use: otherwise the key would close something of another app.
    func takeKeys() {
        let menu = NSMenu(), top = NSMenuItem(), own = NSMenu(title: "Drawing")
        own.addItem(withTitle: "Close", action: #selector(shut), keyEquivalent: "w").target = self
        own.addItem(withTitle: "Quit", action: #selector(shut), keyEquivalent: "q").target = self
        top.submenu = own
        menu.addItem(top)
        NSApp.mainMenu = menu
        DispatchQueue.main.async { self.use() }
    }
    @objc private func shut() { window.performClose(nil) }
    private func use() {
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { say("keys", ["active": NSApp.isActive]) }
    }

    /// Before the other windows again, also out of the Dock.
    func front() {
        if window.isMiniaturized { window.deminiaturize(nil) }
        if !hidden { window.orderFrontRegardless(); use() }
    }
    func windowWillClose(_ notification: Notification) { closed() }
    func windowDidResize(_ notification: Notification) { fit(); follow() }
    func windowDidMove(_ notification: Notification) { follow() }
    /// The finished drawing grows and shrinks with its window, and the tools stay beside Jarvis's round button (Solomon, 31 Dec 2026: "scale what it does to the size
    /// of the window"). What the user has zoomed or moved in it counts on: the same middle, the same share of the window.
    private func follow() {
        guard free, !following else { return }
        following = true
        DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + 0.05) { [self] in
            DispatchQueue.main.sync { following = false }
            turn.lock(); defer { turn.unlock() }
            guard free else { return }
            let size = DispatchQueue.main.sync { page.frame.size }
            _ = until(0.5) { abs((Double(ask("window.innerWidth")) ?? 0) - Double(size.width)) < 2 && abs((Double(ask("window.innerHeight")) ?? 0) - Double(size.height)) < 2 }
            _ = ask("(a=>{const V=window.__jarvisView,W=window.innerWidth,H=window.innerHeight,e=a.scene.getNonDeletedElements();window.__jarvisView={W,H};if(!V||!e.length||(V.W===W&&V.H===H))return 0;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const t of e){x0=Math.min(x0,t.x);y0=Math.min(y0,t.y);x1=Math.max(x1,t.x+t.width);y1=Math.max(y1,t.y+t.height)}const f=(W,H)=>Math.max(0.05,Math.min((W-48)/Math.max(1,x1-x0),(H-120)/Math.max(1,y1-y0))),s=a.state,o=s.zoom.value,z=Math.max(0.1,Math.min(30,o*f(W,H)/f(V.W,V.H)));a.setState({zoom:{value:z},scrollX:W/2/z-(V.W/2/o-s.scrollX),scrollY:(H+72)/2/z-((V.H+72)/2/o-s.scrollY)});return 1})(\(Self.theApp))")
            clearOrb()
        }
    }
    /// What was changed by hand is kept before the window goes; it goes within a second in any case.
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        guard let f = file, free, !leaving else { return true }
        leaving = true
        var gone = false
        let go = { [window] in if !gone { gone = true; window.close() } }
        page.evaluateJavaScript("String(\(Self.scene))") { r, _ in
            if let s = r as? String, s.count > 80 { try? s.write(toFile: f + ".excalidraw", atomically: true, encoding: .utf8) }
            go()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { go() }
        return false
    }
    /// Closed by Jarvis: like the red button.
    func end() { DispatchQueue.main.async { if self.windowShouldClose(self.window) { self.window.close() } } }
    /// Only this piece of the board is shown, as a sheet on the user's own Excalidraw page (src/drawing/tab.js): the window is no window of its own, it has
    /// no edge and no shadow, clicks go through it to the page below.
    private var piece: NSRect?
    func asSheet() {
        window.styleMask = [.borderless]
        window.hasShadow = false
        window.ignoresMouseEvents = true
        window.contentMinSize = .zero
        window.alphaValue = 0
        window.animationBehavior = .none
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
        window.level = .floating
        window.orderFrontRegardless()
    }
    /// The sheet lies here on the screen (from its bottom left corner, as macOS counts) and shows this piece of the board.
    func lay(_ piece: NSRect, at place: NSRect) {
        self.piece = piece
        window.setFrame(place, display: true)
        fit()
    }
    /// Seen or not, at once: the user may be looking at something else, and at the end the page itself has the drawing.
    func seen(_ on: Bool) { window.alphaValue = on ? 1 : 0; arrow.isHidden = !on; if on { window.orderFrontRegardless() } }

    /// The whole board, as large as the window lets it be, in its middle.
    private func fit() {
        guard let all = window.contentView?.bounds.size, all.width > 0, all.height > 0 else { return }
        if free { // Excalidraw fills the window, under the bar with the three buttons
            let bar = max(0, window.frame.height - window.contentLayoutRect.height)
            stage.frame = NSRect(origin: .zero, size: all)
            stage.bounds = stage.frame
            page.frame = NSRect(x: 0, y: bar, width: all.width, height: max(1, all.height - bar))
            return
        }
        page.frame = home
        if let piece {
            stage.frame = NSRect(origin: .zero, size: all)
            stage.bounds = piece
            return
        }
        // Excalidraw's tools are seen while Jarvis draws: the row at the top and the panel with the colours at the left (Solomon, 31 Dec 2026).
        let whole = CGSize(width: made.width + tools.width, height: made.height + tools.height)
        let k = min(all.width / whole.width, all.height / whole.height), size = CGSize(width: (whole.width * k).rounded(), height: (whole.height * k).rounded())
        stage.frame = NSRect(x: ((all.width - size.width) / 2).rounded(), y: ((all.height - size.height) / 2).rounded(), width: size.width, height: size.height)
        stage.bounds = NSRect(x: -tools.width, y: stage.isFlipped ? -tools.height : 0, width: whole.width, height: whole.height)
    }

    private static let scene = "(a=>JSON.stringify({type:'excalidraw',version:2,source:'https://excalidraw.com',elements:a.scene.getNonDeletedElements(),appState:{viewBackgroundColor:a.state.viewBackgroundColor,gridSize:null},files:a.files||{}}))(\(theApp))"
    /// The finished drawing as a file Excalidraw opens, and as a picture. Called before it is handed over: the picture shows the drawing alone.
    func keep(_ base: String) -> Bool {
        try? FileManager.default.createDirectory(atPath: (base as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
        let done = DispatchSemaphore(value: 0)
        DispatchQueue.main.async { [page, made] in
            let c = WKSnapshotConfiguration()
            c.rect = NSRect(x: Self.past.left, y: Self.past.top, width: made.width, height: made.height)
            page.takeSnapshot(with: c) { i, _ in
                if let t = i?.tiffRepresentation { try? NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: base + ".png")) }
                done.signal()
            }
        }
        _ = done.wait(timeout: .now() + 5)
        let all = ask(Self.scene)
        guard all.count > 80, (try? all.write(toFile: base + ".excalidraw", atomically: true, encoding: .utf8)) != nil else { return false }
        file = base
        return true
    }

    /// Hands the finished drawing over: Excalidraw's tools come into view, the drawing lies whole in the window, the tool is the one that takes and moves things.
    func loose() {
        turn.lock(); defer { turn.unlock() }
        guard !free else { return }
        _ = ask("(a=>{const s=a.state;window.__jarvis={currentItemStrokeColor:s.currentItemStrokeColor,currentItemBackgroundColor:s.currentItemBackgroundColor,currentItemRoundness:s.currentItemRoundness,currentItemRoughness:s.currentItemRoughness,currentItemOpacity:s.currentItemOpacity,};a.setState(p=>({currentItemStrokeColor:'#1e1e1e',currentItemBackgroundColor:'transparent',currentItemRoundness:'round',currentItemRoughness:1,currentItemOpacity:100,openMenu:null,openPopup:null,activeTool:{...p.activeTool,type:'selection',customType:null,lastActiveTool:null,locked:false}}));return 1})(\(Self.theApp))")
        defer { uncovered() }
        var wide = 0.0
        DispatchQueue.main.sync { free = true; stage.through = true; (window.contentView as? Cover)?.through = true; fit(); wide = Double(page.frame.width) }
        _ = until(1.5) { abs((Double(state("width")) ?? 0) - wide) < 2 }
        _ = ask("(()=>{document.getElementById('jarvis-welcome')?.remove();return 1})()") // the whole page is in view now, its welcome words too
        unsteady()
        clearOrb()
        // The whole drawing in view, under the row of tools.
        _ = ask("(a=>{const e=a.scene.getNonDeletedElements();if(!e.length)return 0;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const t of e){x0=Math.min(x0,t.x);y0=Math.min(y0,t.y);x1=Math.max(x1,t.x+t.width);y1=Math.max(y1,t.y+t.height)}const W=window.innerWidth,H=window.innerHeight,top=96,pad=24;window.__jarvisView={W,H};const w=x1-x0,h=y1-y0,z=Math.max(0.1,Math.min(1,(W-2*pad)/w,(H-top-pad)/h));a.setState({zoom:{value:z},scrollX:(W/z-w)/2-x0,scrollY:(top+(H-top-pad-h*z)/2)/z-y0});return 1})(\(Self.theApp))")
        tool = nil
        Thread.sleep(forTimeInterval: 0.45) // the page has drawn itself in its new place
    }
    /// A picture of the page as it is, over the page: while the drawing is saved and handed over it would jump about for a moment.
    func cover() {
        let done = DispatchSemaphore(value: 0)
        DispatchQueue.main.async { [self] in
            let c = WKSnapshotConfiguration(), seen = stage.bounds
            c.rect = page.convert(seen, from: stage) // without it only the seen part comes, stretched to the whole page
            page.takeSnapshot(with: c) { [self] image, _ in
                defer { done.signal() }
                guard let image, let whole = window.contentView else { return }
                let v = NSImageView(frame: whole.convert(seen, from: stage)) // on the window: the stage changes its scale at the handover
                v.image = image
                v.imageScaling = .scaleAxesIndependently
                v.wantsLayer = true
                whole.addSubview(v, positioned: .above, relativeTo: stage)
                still = v
            }
        }
        _ = done.wait(timeout: .now() + 2)
    }
    private func uncovered() {
        DispatchQueue.main.async { [self] in
            guard let v = still else { return }
            still = nil
            NSAnimationContext.runAnimationGroup({ $0.duration = 0.25; v.animator().alphaValue = 0 }, completionHandler: { v.removeFromSuperview() })
        }
    }
    /// Takes the board back to draw on it: as it was while drawing, empty when a new picture comes.
    func tight(empty: Bool) {
        turn.lock(); defer { turn.unlock() }
        guard free else { return }
        DispatchQueue.main.sync {
            free = false; stage.through = false; (window.contentView as? Cover)?.through = false; leaving = false
            fit()
            if empty { blank.frame = stage.bounds; stage.addSubview(blank, positioned: .below, relativeTo: arrow) }
        }
        if empty { file = nil }
        _ = until(1.5) { abs((Double(state("width")) ?? 0) - Double(home.width)) < 2 }
        let at = began.map { "scrollX:\($0.x),scrollY:\($0.y)," } ?? ""
        _ = ask("(a=>{const k=window.__jarvis||{};\(empty ? "a.updateScene({elements:[]});" : "")a.setState(p=>({...k,\(at)zoom:{value:1},selectedElementIds:{},openMenu:null,openPopup:null,activeTool:{...p.activeTool,locked:true}}));return 1})(\(Self.theApp))")
        _ = until(1) { state("zoom.value") == "1" && (!empty || strokesThere == 0) }
        tool = nil
        places = [:]
    }

    /// The board under the white sheet: called when the first stroke is there.
    func uncover() { DispatchQueue.main.async { self.blank.removeFromSuperview() } }

    // MARK: Pointer and keys. `x`, `y`: points of the page from its top left corner.

    private func send(_ t: NSEvent.EventType, _ at: CGPoint) {
        if t == .leftMouseDown { presses += 1 }
        let down = t == .leftMouseDown || t == .leftMouseDragged
        let place = stage.convert(CGPoint(x: at.x + page.frame.minX, y: at.y + page.frame.minY), to: nil) // right at any size of the window
        guard let e = NSEvent.mouseEvent(with: t, location: place, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                         context: nil, eventNumber: presses, clickCount: t == .leftMouseDown || t == .leftMouseUp ? 1 : 0, pressure: down ? 1 : 0) else { return }
        switch t {
        case .leftMouseDown: page.mouseDown(with: e)
        case .leftMouseUp: page.mouseUp(with: e)
        case .leftMouseDragged: page.mouseDragged(with: e)
        default: page.mouseMoved(with: e)
        }
    }

    /// One stroke through these points of the board; `slow`: the wait between two of them. Returns when the page has taken it.
    func stroke(_ points: [CGPoint], ends: CGPoint? = nil, slow: TimeInterval = 0) {
        let p = Self.past, all = points.map { CGPoint(x: $0.x + p.left, y: $0.y + p.top) }, end = ends.map { CGPoint(x: $0.x + p.left, y: $0.y + p.top) } ?? all.last!
        DispatchQueue.main.sync { arrow.goal = points[0]; send(.leftMouseDown, all[0]) }
        for (i, q) in all.enumerated().dropFirst() {
            if slow > 0 { Thread.sleep(forTimeInterval: slow) }
            DispatchQueue.main.sync { arrow.goal = points[i]; send(.leftMouseDragged, i == all.count - 1 ? end : q) }
        }
        if slow > 0 { Thread.sleep(forTimeInterval: slow) }
        DispatchQueue.main.sync { send(.leftMouseUp, end) }
        timed("taken") { taken() }
    }

    private func click(_ at: CGPoint) { DispatchQueue.main.sync { send(.mouseMoved, at); send(.leftMouseDown, at); send(.leftMouseUp, at) } }

    private func key(_ code: UInt16, _ letter: String) {
        DispatchQueue.main.sync {
            page.inputContext?.activate()
            for t in [NSEvent.EventType.keyDown, .keyUp] {
                guard let e = NSEvent.keyEvent(with: t, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                                               context: nil, characters: letter, charactersIgnoringModifiers: letter, isARepeat: false, keyCode: code) else { continue }
                if t == .keyDown { page.keyDown(with: e) } else { page.keyUp(with: e) }
            }
        }
    }

    private func type(_ words: String) {
        DispatchQueue.main.sync {
            page.inputContext?.activate()
            page.perform(NSSelectorFromString("selectAll:"), with: nil)
            let s = NSSelectorFromString("insertText:replacementRange:")
            guard page.responds(to: s) else { return }
            typealias F = @convention(c) (AnyObject, Selector, Any, NSRange) -> Void
            unsafeBitCast(page.method(for: s), to: F.self)(page, s, words, NSRange(location: NSNotFound, length: 0))
        }
    }

    /// Waits until the page has taken every stroke sent so far: the pointer goes exactly as fast as the board can follow.
    func taken() {
        let done = DispatchSemaphore(value: 0)
        DispatchQueue.main.async { [page] in
            let s = NSSelectorFromString("_doAfterProcessingAllPendingMouseEvents:")
            if page.responds(to: s) {
                typealias F = @convention(c) (AnyObject, Selector, @escaping @convention(block) () -> Void) -> Void
                unsafeBitCast(page.method(for: s), to: F.self)(page, s) { done.signal() }
            } else { page.evaluateJavaScript("1") { _, _ in done.signal() } }
        }
        _ = done.wait(timeout: .now() + 10)
    }

    // MARK: Looking at the page. Nothing in it is changed by code.

    func ask(_ js: String) -> String {
        let done = DispatchSemaphore(value: 0)
        var answer = ""
        DispatchQueue.main.async { [page] in page.evaluateJavaScript("String(\(js))") { r, _ in answer = r as? String ?? ""; done.signal() } }
        _ = done.wait(timeout: .now() + 10)
        return answer
    }
    /// The strokes from the n-th on, as Excalidraw keeps them: for a tab of the user's own (src/drawing/tab.js).
    func parts(from n: Int) -> [String: Any] {
        ["from": n, "parts": ask("JSON.stringify(\(Self.theApp).scene.getNonDeletedElements().slice(\(max(0, n))))")]
    }
    func state(_ what: String) -> String { ask("\(Self.theApp).state.\(what)") }
    var strokesThere: Int { Int(ask("\(Self.theApp).scene.getNonDeletedElements().length")) ?? -1 }
    /// Where the newest strokes begin, as "x y".
    func newest(_ n: Int) -> [CGPoint] {
        ask("\(Self.theApp).scene.getNonDeletedElements().slice(-\(n)).map(e=>e.x+' '+e.y).join(';')").split(separator: ";").compactMap {
            let v = $0.split(separator: " ").compactMap { Double($0) }
            return v.count == 2 ? CGPoint(x: v[0] - Self.past.left, y: v[1] - Self.past.top) : nil
        }
    }
    /// What the page complains about, in its own words; empty when all is well.
    var warning: String {
        ask("[\(Self.theApp).state.errorMessage||'',...[...document.querySelectorAll('.Modal,.Toast,.collab-errors-button,[class*=alertalert]')].map(e=>(e.innerText||e.title||e.className).trim())].filter(Boolean).join(' | ')")
    }

    /// Why the board is not ready, for the log.
    var mood: String { ask("(s=>[s.activeTool.type,s.activeTool.locked,s.currentItemRoundness,s.currentItemRoughness,s.currentItemStrokeColor,s.openMenu,s.openPopup].join(' '))(\(Self.theApp).state)+' '+document.title+' '+innerWidth+'x'+innerHeight") }

    @discardableResult
    func until(_ seconds: Double, _ ok: () -> Bool) -> Bool {
        let end = Date().addingTimeInterval(seconds)
        while !ok() {
            if Date() > end { return false }
            Thread.sleep(forTimeInterval: 0.002)
        }
        return true
    }

    // MARK: The tools

    enum Tool: String { case rectangle, ellipse, freedraw
        var key: (UInt16, String) { switch self { case .rectangle: (15, "r"); case .ellipse: (31, "o"); case .freedraw: (35, "p") } } }
    private(set) var tool: Tool?

    /// Ready to draw: the page is there, the tool stays chosen after a stroke, edges are sharp and straight, shapes have no outline.
    func ready(within seconds: Double) -> Bool {
        guard until(seconds, { missing != nil || ask("!!document.querySelector('[data-testid=toolbar-rectangle]')") == "true" && !state("isLoading").hasPrefix("t") }), missing == nil else { return false }
        if began == nil { began = (state("scrollX"), state("scrollY")) }
        clearOrb()
        choose(.rectangle)
        // Locked already on a board used again: a click would unlock it, and Excalidraw then goes back to its arrow.
        if state("activeTool.locked") != "true" { press("[data-testid=toolbar-lock]") { self.state("activeTool.locked") == "true" } }
        press("[data-testid=sharp],[title=Sharp] input") { self.state("currentItemRoundness") == "sharp" }
        press("[title=Architect] input") { self.state("currentItemRoughness") == "0" }
        colour("transparent", line: true)
        steady()
        taken()
        return state("activeTool.locked") == "true" && state("currentItemRoughness") == "0" && state("currentItemStrokeColor") == "transparent"
    }

    /// The panel of colours is seen all the time while Jarvis paints (Solomon, 31 Dec 2026). Excalidraw shuts it at every stroke on the board, which flickered:
    /// a still copy of it stays where it was and shows each new colour, the real one works unseen underneath.
    private func steady() {
        _ = ask("(()=>{if(window.__jarvisColours)return 1;const s=document.createElement('style');s.id='jarvis-colours-style';s.textContent='[data-radix-popper-content-wrapper]:has(.color-picker-input):not([data-jarvis-copy]){opacity:0!important}[data-jarvis-copy],[data-jarvis-copy] *{animation:none!important;transition:none!important;pointer-events:none!important}';document.head.appendChild(s);let was='',home='';const o=new MutationObserver(()=>{const i=document.querySelector('.color-picker-input:not([data-jarvis-copy] *)'),w=i&&i.closest('[data-radix-popper-content-wrapper]');if(!w)return;const t=w.style.transform;if(!t||t.includes('%'))return;if(!home)home=t;if(t!==home){const f=document.querySelector('[data-jarvis-copy] .color-picker-input');if(f)f.value=i.value;return}const now=i.value+w.style.transform;if(now===was)return;was=now;const c=w.cloneNode(true),f=c.querySelector('.color-picker-input');if(f)f.value=i.value;c.setAttribute('data-jarvis-copy','1');const old=document.querySelector('[data-jarvis-copy]');if(old)old.replaceWith(c);else w.parentNode.appendChild(c)});o.observe(document.body,{childList:true,subtree:true,attributes:true});window.__jarvisColours=o;return 1})()")
    }
    /// The page is the user's again: the copy goes, the panel is Excalidraw's own.
    private func unsteady() {
        _ = ask("(()=>{const o=window.__jarvisColours;if(o)o.disconnect();window.__jarvisColours=null;for(const e of document.querySelectorAll('[data-jarvis-copy],#jarvis-colours-style'))e.remove();return 1})()")
    }

    /// Excalidraw draws every stroke there is anew, 60 times a second. While Jarvis paints, 20 times are enough: 4,320 strokes instead of 3,604 in the same
    /// time (measured 1 Jan 2027). At any other time the page keeps its own pace. Jarvis's pointer is not part of the page and stays smooth.
    private static let calmer = """
    (()=>{const real=window.requestAnimationFrame.bind(window),undo=window.cancelAnimationFrame.bind(window);let last=0,list=new Map(),on=false,id=-1;window.__jarvisEvery=0;
    const run=(t)=>{if(performance.now()-last<window.__jarvisEvery-2){real(run);return}last=performance.now();on=false;const now=list;list=new Map();for(const i of [...now.keys()]){const f=now.get(i);if(!f)continue;now.delete(i);current=now;try{f(t)}catch(e){setTimeout(()=>{throw e})}}};let current=list;
    window.requestAnimationFrame=(f)=>{if(!window.__jarvisEvery&&!on)return real(f);const i=id--;list.set(i,f);if(!on){on=true;real(run)}return i};
    window.cancelAnimationFrame=(i)=>{if(i<0){list.delete(i);current.delete(i)}else undo(i)}})()
    """
    /// `ms`: the least time between two pictures of the page; 0 is its own pace.
    func frames(every ms: Int) { _ = ask("window.__jarvisEvery=\(ms)") }

    /// Both styles are there before the page shows anything: Excalidraw's offer of its paid plan is not shown, and its welcome words are never seen in pieces.
    private static func dressed(_ welcome: String) -> String {
        "(()=>{const add=(id,css)=>{const s=document.createElement('style');s.id=id;s.textContent=css;document.documentElement.appendChild(s)};add('jarvis-plain','a[href*=\"plus.excalidraw\"],.plus-banner,.plus-button{display:none!important}');add('jarvis-welcome','\(welcome)')})()"
    }

    /// Jarvis's round button hangs at the top middle of the screen: Excalidraw's row of tools moves aside, so that every tool is seen (Solomon, 31 Dec 2026).
    private func clearOrb() {
        guard tools.height > 0 else { return }
        var middle = CGFloat.nan, half = CGFloat(34)
        DispatchQueue.main.sync {
            guard let screen = window.screen else { return }
            let inWindow = window.convertPoint(fromScreen: NSPoint(x: screen.frame.midX, y: screen.frame.maxY))
            let here = stage.convert(inWindow, from: nil)
            middle = window.frame.maxY > screen.frame.maxY - 130 ? here.x - page.frame.minX : -9999 // lower down the button hangs over nothing
            half = 34 * stage.bounds.width / max(1, stage.frame.width)
        }
        guard middle.isFinite else { return }
        // The tools have the size they have on Excalidraw's own page, however much the board is scaled down to fit the window (Solomon, 31 Dec 2026).
        _ = ask("((c,h,k)=>{const e=document.querySelector('.App-toolbar-container')||document.querySelector('.App-toolbar');if(!e)return 0;e.style.transform='';const r=e.getBoundingClientRect();if(r.right<c-h||r.left>c+h)return 0;const room=c-h-20,over=window.innerWidth-c-h-20;if(room<r.width&&over>=r.width){e.style.transform='translateX('+Math.round(c+h+12-r.left)+'px)';return 1}const s=Math.max(1,Math.min(k,room/r.width));e.style.transformOrigin='right top';const d=Math.round(c-h-12-r.right);e.style.transform='translateX('+d+'px) scale('+s.toFixed(3)+')';return d})(\(Int(middle)),\(Int(half)),\(Double(half) / 34))")
        places = [:]
    }

    func choose(_ t: Tool) {
        guard tool != t else { return }
        for _ in 0..<5 {
            timed("tool") { key(t.key.0, t.key.1); _ = until(0.5) { state("activeTool.type") == t.rawValue } }
            if state("activeTool.type") == t.rawValue { break }
        }
        tool = t
    }

    /// Clicks on something the page shows, at a part of its width, until it has had its effect.
    @discardableResult
    func press(_ what: String, nth: Int = 0, part: Double = 0.5, _ worked: () -> Bool) -> Bool {
        let name = "\(tool?.rawValue ?? "") \(what) \(nth) \(part)"
        for _ in 0..<4 {
            if places[name] == nil {
                let v = ask("(()=>{const e=document.querySelectorAll('\(what)')[\(nth)],o=e&&(e.type=='range'?e:e.closest('label,button')||e),r=o&&o.getBoundingClientRect();return r&&r.width?(r.x+r.width*\(part))+' '+(r.y+r.height/2):''})()").split(separator: " ").compactMap { Double($0) }
                if v.count == 2 { places[name] = CGPoint(x: v[0], y: v[1]) }
            }
            if let at = places[name] { click(at); taken() }
            if timed("press", { until(0.25, worked) }) { return true }
            places[name] = nil
            missed.insert(name + " " + state("currentItemOpacity"))
        }
        return worked()
    }

    /// `part`: 30, 50 or 100 per cent.
    func opacity(_ part: Int) { press("input[type=range]", part: min(0.999, Double(part) / 100)) { self.state("currentItemOpacity") == "\(part)" } }
    func width(_ n: Int) { press("[data-testid^=strokeWidth]", nth: n) { self.state("currentItemStrokeWidthKey") == ["thin", "medium", "bold"][n] } }

    /// The next colour, typed into the panel like by hand: the panel's button, the code, the button again.
    @discardableResult
    func colour(_ code: String, line: Bool) -> Bool {
        let now = line ? "currentItemStrokeColor" : "currentItemBackgroundColor", field = "document.querySelector('.color-picker-input:not([data-jarvis-copy] *)')"
        for _ in 0..<3 {
            if state(now).lowercased() == code { return true }
            let title = line ? "stroke" : "background", name = "\(tool == .freedraw) colour \(title)"
            if places[name] == nil {
                let v = ask("(()=>{const e=[...document.querySelectorAll('button')].find(b=>/\(title) color picker/i.test(b.title+(b.getAttribute('aria-label')||''))),r=e&&e.getBoundingClientRect();return r&&r.width?(r.x+r.width/2)+' '+(r.y+r.height/2):''})()").split(separator: " ").compactMap { Double($0) }
                if v.count == 2 { places[name] = CGPoint(x: v[0], y: v[1]) }
            }
            guard let button = places[name] else { continue }
            timed("button") { click(button) }
            var v: [Double] = []
            guard timed("field", { until(0.6, { v = ask("(e=>{const r=e&&e.getBoundingClientRect();return r&&r.width?(r.x+r.width-6)+' '+(r.y+r.height/2)+(document.activeElement===e?' 1':' 0'):''})(\(field))").split(separator: " ").compactMap { Double($0) }; return v.count == 3 }) }) else { places[name] = nil; continue }
            if v[2] == 0 {
                click(CGPoint(x: v[0], y: v[1]))
                timed("focus") { _ = until(0.4) { ask("document.activeElement===\(field)") == "true" } }
            }
            type(code.hasPrefix("#") ? String(code.dropFirst()) : code)
            timed("typed") { _ = until(0.4) { state(now).lowercased() == code } }
            click(button)
            timed("closed") { taken(); _ = until(0.4) { ask("!\(field)") == "true" } }
        }
        return state(now).lowercased() == code
    }
}
