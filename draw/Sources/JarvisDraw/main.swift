// JarvisDraw [--place full|left|right] [--frame x,y,w,h] [--colours tip,middle,body,tail,shadow] [--strokes n] [--seconds n] [--hidden] [--plan file.png]
// Opens an empty board at once. Reads one JSON object a line: {"picture": "<base64>"}, {"pause": true}, {"go": true}, {"stop": true}, {"colours": "<five, or empty for blue>"}.
// Says one a line: ready, first (stroke), done, stopped, error, closed. The board stays open until its window is closed.
import AppKit

signal(SIGPIPE, SIG_IGN) // the service may be gone; the drawing stays
setvbuf(stdout, nil, _IOLBF, 0)
let born = Date(), given = CommandLine.arguments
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
let board = Board(frame: frame, hidden: hidden, paint: paint(option("colours")))
var hand: Hand?, stopped = false
board.closed = { hand?.stop(); say("closed"); exit(0) }

func draw(_ data: Data) {
    guard let subject = Subject(data: data, room: Place.room(frame.size, side)) else { say("error", ["why": "picture"]); return }
    guard board.ready(within: 25) else { say("error", ["why": "board", "page": board.mood]); return }
    if stopped { return }
    var limits = Hand.Limits()
    if let n = option("strokes").flatMap({ Int($0) }) { limits.strokes = n }
    if let n = option("seconds").flatMap({ Double($0) }) { limits.seconds = n }
    let corner = Place.corner(CGSize(width: subject.width, height: subject.height), in: frame.size, side)
    let h = Hand(board: board, subject: subject, corner: corner, limits: limits), began = Date()
    hand = h
    h.first = { say("first") }
    DispatchQueue.main.async { board.arrow.show() }
    let whole = h.draw()
    DispatchQueue.main.async { board.arrow.hide() }
    let seconds = (Date().timeIntervalSince(began) * 10).rounded() / 10
    say(whole ? "done" : "stopped", ["strokes": h.drawn, "there": board.strokesThere, "again": h.lost, "colours": h.colours, "seconds": seconds, "spent": board.spent.mapValues { Int($0 * 1000) }, "missed": board.missed.sorted(), "warning": board.warning])
    if let file = option("plan") { save(h.result, subject.width, subject.height, file); shot(file.replacingOccurrences(of: ".png", with: "-board.png")) }
    hand = nil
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

Thread.detachNewThread {
    while let l = readLine() {
        guard let a = try? JSONSerialization.jsonObject(with: Data(l.utf8)) as? [String: Any] else { continue }
        if let small = a["look"] as? [String] {
            let judge = Judge(wanted: a["wanted"] as? [String] ?? [])
            var scores = [Double](repeating: -9, count: small.count), why = [String](repeating: "", count: small.count)
            let lock = NSLock()
            Thread.detachNewThread {
                DispatchQueue.concurrentPerform(iterations: small.count) { i in
                    guard let d = Data(base64Encoded: small[i]), let r = judge.score(d) else { return }
                    lock.withLock { scores[i] = (r.total * 100).rounded() / 100; why[i] = r.why }
                }
                say("looked", ["scores": scores, "why": why])
            }
        }
        if let p = a["picture"] as? String, let d = Data(base64Encoded: p) { Thread.detachNewThread { draw(d) } }
        if let words = a["colours"] as? String { DispatchQueue.main.async { board.arrow.paint(paint(words)) } }
        if a["pause"] != nil { hand?.pause(true) }
        if a["front"] != nil || a["go"] != nil { DispatchQueue.main.async { board.front() } }
        if a["go"] != nil { hand?.pause(false) }
        if a["stop"] != nil { stopped = true; hand?.stop() }
        if a["close"] != nil { exit(0) }
    }
    if hidden { exit(0) }
}
app.run()
