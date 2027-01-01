// JarvisDraw [--place full|left|right] [--frame x,y,w,h] [--colours tip,middle,body,tail,shadow] [--strokes n] [--seconds n] [--hidden] [--sheet] [--plan file.png] [--wake]
// Opens an empty board at once. Reads one JSON object a line: {"picture": "<base64>", "style": {…}}, {"whole": true}, {"pause": true}, {"go": true}, {"place": {…}}, {"cover": true}, {"stop": true}, {"view": true}, {"change": …}, {"finer": …}, {"colours": "<five, or empty for blue>"}.
// Says one a line: ready, size, first (stroke), done, stopped, error, closed. The board stays open until its window is closed.
import AppKit
import Painter

signal(SIGPIPE, SIG_IGN) // the service may be gone; the drawing stays
setvbuf(stdout, nil, _IOLBF, 0)
let born = Date(), given = CommandLine.arguments
if given.contains("--wake") { Reader.wake(); exit(0) } // no board: only makes this Mac's reader of letters ready (src/drawing/board.js, wakeReader)
func option(_ name: String) -> String? { given.firstIndex(of: "--" + name).flatMap { $0 + 1 < given.count ? given[$0 + 1] : nil } }
func say(_ what: String, _ more: [String: Any] = [:]) {
    var all = more
    all["event"] = what
    all["ms"] = Int(Date().timeIntervalSince(born) * 1000)
    if let d = try? JSONSerialization.data(withJSONObject: all, options: .sortedKeys) { print(String(decoding: d, as: UTF8.self)) }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let screen = NSScreen.main ?? NSScreen.screens[0], hidden = given.contains("--hidden"), side = option("place")
let wish = option("frame")?.split(separator: ",").compactMap({ Double($0) }) ?? []
let frame = Place.window(side, free: screen.visibleFrame, wished: wish.count == 4 ? NSRect(x: wish[0], y: screen.frame.maxY - wish[1] - wish[3], width: wish[2], height: wish[3]) : nil)
/// Five colours as "tip,middle,body,tail,shadow"; anything else is Jarvis's own blue.
func paint(_ words: String?) -> PointerPaint {
    let wished = words?.split(separator: ",").compactMap { UInt32($0, radix: 16) } ?? [], c = wished.count == 5 ? wished : [0xa9c3ff, 0x3c68dc, 0x2149b8, 0x17348c, 0x040c2c]
    return PointerPaint(tip: c[0], sky: c[1], azure: c[2], tail: c[3], shadow: c[4])
}
let tools = hidden ? CGSize.zero : side == "left" || side == "right" ? CGSize(width: 0, height: 116) : CGSize(width: 236, height: 116)
let board = Board(frame: frame, hidden: hidden, paint: paint(option("colours")), tools: tools)
var hand: Hand?, stopped = false
/// Where the next finished drawing is kept, without its ending.
var kept: String?
if !hidden { board.takeKeys() }
Place.toolsAbove = !hidden
if !hidden { board.tools = tools }
/// "--sheet": the picture is made on the user's own Excalidraw page in the browser. Says "size", waits for {"place": {x, y, zoom}}, and shows only the
/// picture's piece of the board exactly there, stroke by stroke; {"cover": false} takes it away, once the page itself has the drawing.
/// The pointer is shown over everything, moving along each stroke as it is made; it takes no click.
let sheet = hidden && given.contains("--sheet")
var glass: NSWindow?
if sheet {
    board.asSheet()
    let w = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
    w.isOpaque = false; w.backgroundColor = .clear; w.hasShadow = false; w.ignoresMouseEvents = true; w.level = .statusBar
    w.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
    board.arrow.removeFromSuperview()
    board.arrow.frame = NSRect(origin: .zero, size: screen.frame.size)
    w.contentView?.addSubview(board.arrow)
    w.orderFrontRegardless()
    glass = w
}
board.closed = { hand?.stop(); say("closed"); exit(0) }

/// The picture's place on the board, and where its top left corner lies on the screen (from the screen's top left corner) at which size. Main thread only.
var spot: (on: NSRect, at: (x: CGFloat, y: CGFloat, zoom: CGFloat)?)?
/// White round the picture, in points of the screen: as RIM in src/drawing/sheet.js.
let rim: CGFloat = 12
/// The glass lies on the display the picture is on: places are counted from the top left corner of the first display, as Safari's windows are.
func display(at p: CGPoint) -> NSRect { (NSScreen.screens.first { $0.frame.contains(p) } ?? NSScreen.main ?? NSScreen.screens[0]).frame }
/// The user's own hand on the page while the picture lies over it: scrolling, zooming or a click moves what is underneath, so Jarvis is told.
/// What programs send carries their number, and does not count.
var feeling: Any?, felt = Date.distantPast
func feel() {
    guard feeling == nil else { return }
    feeling = NSEvent.addGlobalMonitorForEvents(matching: [.scrollWheel, .magnify, .leftMouseDown]) { e in
        guard e.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID) ?? 0 == 0, glass?.frame.contains(NSEvent.mouseLocation) == true, Date().timeIntervalSince(felt) > 0.15 else { return }
        felt = Date(); say("touched")
    }
}
func place(_ x: Double, _ y: Double, _ zoom: Double) {
    guard let on = spot?.on, zoom > 0 else { return }
    let k = CGFloat(zoom), r = on.insetBy(dx: -rim / k, dy: -rim / k), size = CGSize(width: r.width * k, height: r.height * k)
    spot?.at = (CGFloat(x), CGFloat(y), k)
    board.arrow.zoom = k
    let top = NSScreen.screens[0].frame.maxY, lies = NSRect(origin: CGPoint(x: CGFloat(x) - rim, y: top - CGFloat(y) + rim - size.height), size: size)
    let area = display(at: CGPoint(x: lies.midX, y: lies.midY))
    if let glass, glass.frame != area { glass.setFrame(area, display: true); board.arrow.frame = NSRect(origin: .zero, size: area.size) }
    board.arrow.shift = CGPoint(x: CGFloat(x) - area.minX - on.minX * k, y: CGFloat(y) - (top - area.maxY) - on.minY * k)
    board.lay(r, at: lies)
    feel()
    board.seen(true)
}

func draw(_ data: Data, _ style: PainterStyle?) {
    while working.withLock({ busy }) { usleep(50_000) } // a drawing on this board is being stopped
    stopped = false
    board.tight(empty: true)
    guard let subject = Subject(data: data, room: Place.room(frame.size, side)) else { say("error", ["why": "picture"]); return }
    let corner = Place.corner(CGSize(width: subject.width, height: subject.height), in: frame.size, side)
    if sheet { spot = (NSRect(origin: corner, size: CGSize(width: subject.width, height: subject.height)), nil); say("size", ["w": subject.width, "h": subject.height]) }
    guard board.ready(within: 25) else { say("error", ["why": board.missing == nil ? "board" : "offline", "page": board.missing ?? board.mood]); return }
    // Always an answer: whoever asked waits for it (1 Jan 2027: a drawing whose place was never found stood at "Drawing" for good).
    if stopped { say("stopped", ["strokes": 0]); return }
    if sheet { // no stroke before the page lies still and its place there is known
        let end = Date().addingTimeInterval(40)
        while !DispatchQueue.main.sync(execute: { spot?.at != nil }), !stopped, Date() < end { usleep(10_000) }
        if stopped { say("stopped", ["strokes": 0]); return }
        guard Date() < end else { say("error", ["why": "place"]); return }
    }
    var limits = Hand.Limits()
    if let n = option("strokes").flatMap({ Int($0) }) { limits.strokes = n }
    if let n = option("seconds").flatMap({ Double($0) }) { limits.seconds = n }
    let h = Hand(board: board, subject: subject, corner: corner, limits: limits, style: style), began = Date()
    hand = h
    working.withLock { busy = true }
    sheets = []
    h.first = { say("first") }
    DispatchQueue.main.async { board.arrow.show() }
    run(h, began)
}
/// Draws what there is to draw, and says how it went. `past`: changes already told of.
func run(_ h: Hand, _ began: Date) {
    board.tight(empty: false) // a change to a drawing that was handed over
    board.frames(every: 50)
    let subject = h.subject, whole = h.draw()
    board.frames(every: 0)
    DispatchQueue.main.async { board.arrow.hide() }
    let seconds = (Date().timeIntervalSince(began) * 10).rounded() / 10
    say(whole ? "done" : "stopped", ["strokes": h.drawn, "there": board.strokesThere, "again": h.lost, "colours": h.colours, "seconds": seconds, "spent": board.spent.mapValues { Int($0 * 1000) }, "missed": board.missed.sorted(), "warning": board.warning])
    if let file = option("plan") { save(h.result, subject.width, subject.height, file); shot(file.replacingOccurrences(of: ".png", with: "-board.png")) }
    // Jarvis keeps every drawing by itself, then it is the user's: Excalidraw with its tools, every part to be taken and changed (Solomon, 31 Dec 2026).
    if !hidden { board.cover() }
    if h.drawn > 0, let base = kept, board.keep(base) { say("saved", ["file": base + ".excalidraw"]) }
    if !hidden { board.loose() }
    working.withLock { busy = false }
    if !whole { hand = nil }
}

let working = NSLock(), changing = DispatchQueue(label: "changes")
var busy = false, sheets: [Sheet] = []
/// One change after the other: {"change": [steps]}, {"change": "undo"} or {"finer": place}. Says "changed" with what part of the picture it is, or "unchanged" with the reason.
func change(_ what: Any, finer: Bool) {
    guard let h = hand else { say("unchanged", ["why": "there is no drawing"]); return }
    let now = Sheet(w: h.subject.width, h: h.subject.height, c: h.subject.rgb), from = Date()
    do {
        var part = 0.0
        if finer {
            let m = try Change.region(what, now)
            part = Double(m.reduce(0, +)) / Double(m.count)
            h.finer(m.map { UInt8($0 * 255) }, part: part)
        } else {
            var new = now
            if what as? String == "undo" {
                guard let old = sheets.popLast() else { throw Change.Failed(why: "nothing to take back") }
                new = old
            } else { new = try Change.apply(what as? [Change.Step] ?? [], to: now, before: sheets) }
            let (places, much) = Change.differ(now, new)
            guard much > 0.0004, let subject = Subject(sheet: new) else { throw Change.Failed(why: "nothing changed") }
            if what as? String != "undo" { sheets.append(now) }
            part = much
            h.change(to: subject, only: places, part: much)
        }
        let rests = working.withLock { () -> Bool in defer { busy = true }; return !busy }
        say("changed", ["part": (part * 1000).rounded() / 1000, "took": Int(Date().timeIntervalSince(from) * 1000), "drawing": !rests])
        if rests { DispatchQueue.main.async { board.arrow.show() }; Thread.detachNewThread { run(h, Date()) } }
    } catch { say("unchanged", ["why": (error as? Change.Failed)?.why ?? "\(error)"]) }
}
/// The picture as it is to become, with its changes, in its own size: the same one is wanted in another manner.
func whole() -> String? {
    guard let s = hand?.subject, let i = Sheet(w: s.width, h: s.height, c: s.rgb).image else { return nil }
    return NSBitmapImageRep(cgImage: i).representation(using: .jpeg, properties: [.compressionFactor: 0.95])?.base64EncodedString()
}
/// The picture as it is to become, small, once more with lines at every tenth: whoever looks at it can name places.
func views() -> [String] {
    guard let s = hand?.subject, let i = Sheet(w: s.width, h: s.height, c: s.rgb).image else { return [] }
    let k = min(1, 900 / CGFloat(max(s.width, s.height))), w = Int(CGFloat(s.width) * k), h = Int(CGFloat(s.height) * k)
    return [false, true].compactMap { lines in
        guard let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        c.interpolationQuality = .high
        c.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h))
        if lines {
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
            for n in 1..<10 {
                let x = CGFloat(n * w) / 10, y = CGFloat(h) - CGFloat(n * h) / 10
                for (colour, by) in [(NSColor.black.withAlphaComponent(0.55), 1.0), (NSColor.white.withAlphaComponent(0.85), 0.0)] {
                    colour.setFill()
                    NSRect(x: x + by, y: 0, width: 1, height: CGFloat(h)).fill(using: .sourceOver)
                    NSRect(x: 0, y: y - by, width: CGFloat(w), height: 1).fill(using: .sourceOver)
                    let look: [NSAttributedString.Key: Any] = [.font: NSFont.boldSystemFont(ofSize: 13), .foregroundColor: colour.withAlphaComponent(1)]
                    ("\(n * 10)" as NSString).draw(at: NSPoint(x: x + 3 + by, y: CGFloat(h) - 16 - by), withAttributes: look)
                    ("\(n * 10)" as NSString).draw(at: NSPoint(x: 3 + by, y: y - 15 - by), withAttributes: look)
                }
            }
            NSGraphicsContext.restoreGraphicsState()
        }
        return c.makeImage().flatMap { NSBitmapImageRep(cgImage: $0).representation(using: .jpeg, properties: [.compressionFactor: 0.8]) }?.base64EncodedString()
    }
}
/// For tests: what was planned, and what the window shows.
func save(_ rgb: [UInt8], _ w: Int, _ h: Int, _ file: String) {
    guard let p = CGDataProvider(data: Data(rgb) as CFData), let i = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 24, bytesPerRow: w * 3, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: [], provider: p, decode: nil, shouldInterpolate: false, intent: .defaultIntent) else { return }
    try? NSBitmapImageRep(cgImage: i).representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: file))
}
func shot(_ file: String) {
    DispatchQueue.main.async {
        board.page.takeSnapshot(with: nil) { i, _ in
            if let t = i?.tiffRepresentation { try? NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: file)) }
            say("shot")
        }
    }
}

Thread.detachNewThread { Reader.wake() }
Thread.detachNewThread {
    while let l = readLine() {
        guard let a = try? JSONSerialization.jsonObject(with: Data(l.utf8)) as? [String: Any] else { continue }
        if let small = a["look"] as? [String] {
            let judge = Judge(wanted: a["wanted"] as? [String] ?? [], thing: a["thing"] as? [String] ?? [], person: a["person"] as? Bool ?? false, name: a["name"] as? Bool ?? false, alone: a["alone"] as? Bool ?? false)
            var scores = [Double](repeating: -9, count: small.count), why = [String](repeating: "", count: small.count), other = [Bool](repeating: false, count: small.count), company = other, vague = other
            let lock = NSLock()
            Thread.detachNewThread {
                DispatchQueue.concurrentPerform(iterations: small.count) { i in
                    guard let d = Data(base64Encoded: small[i]), let r = judge.score(d) else { return }
                    lock.withLock { scores[i] = (r.total * 100).rounded() / 100; why[i] = r.why; other[i] = r.other; company[i] = r.company; vague[i] = r.vague }
                }
                say("looked", ["scores": scores, "why": why, "other": other, "company": company, "vague": vague])
            }
        }
        if let p = a["letters"] as? String { Thread.detachNewThread { say("letters", Data(base64Encoded: p).flatMap { letters(in: $0) }.map { ["words": $0] } ?? [:]) } }
        if let p = a["picture"] as? String, let d = Data(base64Encoded: p) { let style = (a["style"] as? [String: Any]).map { PainterStyle($0) }; kept = a["save"] as? String; hand?.stop(); Thread.detachNewThread { draw(d, style) } }
        if a["whole"] != nil { changing.async { say("whole", ["pictures": [whole()].compactMap { $0 }]) } }
        if let words = a["colours"] as? String { DispatchQueue.main.async { board.arrow.paint(paint(words)) } }
        if let c = a["change"] { changing.async { change(c, finer: false) } }
        if let c = a["finer"] { changing.async { change(c, finer: true) } }
        if a["view"] != nil { changing.async { say("view", ["pictures": views(), "width": hand?.subject.width ?? 0, "height": hand?.subject.height ?? 0]) } }
        if let n = a["parts"] as? Int { Thread.detachNewThread { say("parts", board.parts(from: n)) } }
        if let f = a["shot"] as? String { shot(f) }
        if let p = a["place"] as? [String: Any], let x = p["x"] as? Double, let y = p["y"] as? Double, let k = p["zoom"] as? Double { DispatchQueue.main.async { place(x, y, k); say("placed") } }
        if let on = a["cover"] as? Bool { DispatchQueue.main.async { board.seen(on); say("covered", ["on": on]) } }
        if a["pause"] != nil { hand?.pause(true) }
        if a["front"] != nil || a["go"] != nil { DispatchQueue.main.async { board.front() } }
        if a["go"] != nil { hand?.pause(false) }
        if a["stop"] != nil { stopped = true; hand?.stop() }
        if a["close"] != nil { if board.file == nil { exit(0) }; board.end() }
    }
    if hidden { exit(0) }
}
app.run()
