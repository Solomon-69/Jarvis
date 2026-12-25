import CoreGraphics
import Foundation

/// A made-up screen: grey, with busy (striped) rectangles.
func screen(_ w: Int, _ h: Int, _ busy: [CGRect]) -> OrbRoom {
    var px = [UInt8](repeating: 200, count: w * h * 4)
    for r in busy { for y in Int(r.minY)..<Int(r.maxY) { for x in Int(r.minX)..<Int(r.maxX) where x % 4 < 2 { for c in 0..<3 { px[(y * w + x) * 4 + c] = 20 } } } }
    return OrbRoom(rgba: px, width: w, height: h, rowBytes: w * 4)
}

@main enum Checks {
    static func main() {
        var bad = 0
        func expect(_ ok: Bool, _ what: String) { if !ok { bad += 1; print("WRONG:", what) } }
        for (w, h) in [(1470, 956), (1280, 800), (2560, 1440)] {
            let home = CGPoint(x: w - 44, y: 81), area = CGRect(x: 32, y: 69, width: w - 64, height: h - 140)
            let c = OrbChoice(home: home, area: area, radius: 34, tight: 30), none = OrbMemory(), nothing: (CGPoint) -> OrbUnder = { _ in .nothing }
            let bar = CGRect(x: 0, y: 40, width: w, height: 60), size = "\(w)x\(h)"
            expect(c.pick(in: screen(w, h, []), now: CGPoint(x: 700, y: 400), before: nil, memory: none, under: nothing) == home, "home when it is free, \(size)")
            let room = screen(w, h, [bar]), p = c.pick(in: room, now: home, before: nil, memory: none, under: nothing)!
            expect(room.free(p, 34) && hypot(p.x - home.x, p.y - home.y) < 70, "the nearest free place, \(size): \(p)")
            expect(c.pick(in: room, now: CGPoint(x: p.x - 20, y: p.y + 40), before: p, memory: none, under: nothing) == CGPoint(x: p.x - 20, y: p.y + 40), "stays where it is when that is free, \(size)")
            expect(c.pick(in: room, now: CGPoint(x: 200, y: 600), before: p, memory: none, under: nothing) == p, "but not far from home, \(size)")
            let q = c.pick(in: room, now: home, before: nil, memory: none) { hypot($0.x - p.x, $0.y - p.y) < 50 ? .control : .nothing }!
            expect(hypot(q.x - p.x, q.y - p.y) >= 50, "never on a button that is not in the picture, \(size)")
            let far = c.pick(in: room, now: home, before: nil, memory: none) { $0.y < 260 && $0.x > CGFloat(w) - 90 ? .content : .nothing }!
            expect(!(far.y < 260 && far.x > CGFloat(w) - 90), "beside a page rather than on it, \(size): \(far)")
            expect(c.pick(in: screen(w, h, [CGRect(x: 0, y: 0, width: w, height: h)]), now: home, before: nil, memory: none, under: nothing) == nil, "nothing free: does not move, \(size)")
            var used = OrbMemory(); used.note(screen(w, h, [bar, CGRect(x: w - 120, y: 100, width: 120, height: 140)]))
            let u = c.pick(in: room, now: home, before: nil, memory: used, under: nothing)!
            expect(!CGRect(x: w - 120, y: 100, width: 120, height: 140).contains(u), "not where something was before, \(size): \(u)")
        }
        let big = screen(2560, 1440, [CGRect(x: 0, y: 40, width: 2560, height: 900)]), t = Date()
        _ = OrbChoice(home: CGPoint(x: 2516, y: 81), area: CGRect(x: 32, y: 69, width: 2496, height: 1300), radius: 34, tight: 30).pick(in: big, now: .zero, before: nil, memory: OrbMemory()) { _ in .nothing }
        print("a large screen took \(Int(Date().timeIntervalSince(t) * 1000)) ms")
        print(bad == 0 ? "all checks passed" : "\(bad) wrong")
    }
}
