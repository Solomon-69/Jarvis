import Foundation

// A made-up aim page: pictures from a clock of its own, no window, no screen. The hand presses what Chase says; the page counts.
struct Dice { var s: UInt64; mutating func next(_ n: Int) -> Int { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return Int(s % UInt64(n)) } }

struct Page {
    static let w = 640, h = 380, frame = 17, hold = 24 // the picture at half size; ms for a picture; ms for a press
    var dice: Dice, left: Int, at: [(x: Int, y: Int, r: Int)] = [], hits = 0, misses = 0, now = 0
    var cells = 0, looks: [(back: UInt8, fill: UInt8, ring: UInt8)] = [(240, 90, 250)], turnAt = Int.max, pauseEvery = 0, pauseMs = 0, comes = 0, together = 1, grows = false, swaps = false, ends = true
    init(_ n: Int, seed: UInt64 = 7) { dice = Dice(s: seed &* 0x9E3779B97F4A7C15); left = n; }
    var look: Int { looks.count == 1 ? 0 : swaps ? hits % looks.count : hits >= turnAt ? 1 : 0 }

    mutating func fill() {
        while at.count < min(together, left) {
            let r = grows ? 7 + dice.next(16) : 14
            let spot = cells > 0 ? (x: 120 + dice.next(cells) * 90, y: 200) : (x: 30 + dice.next(Self.w - 60), y: 60 + dice.next(Self.h - 90))
            if cells == 0, at.contains(where: { abs($0.x - spot.x) < 50 && abs($0.y - spot.y) < 50 }) { continue }
            at.append((spot.x, spot.y, r))
        }
    }
    func picture() -> GreyPicture {
        let k = looks[look], ink: UInt8 = k.back > 128 ? 20 : 230
        var p = [UInt8](repeating: k.back, count: Self.w * Self.h)
        func box(_ x: Int, _ y: Int, _ w: Int, _ h: Int, _ c: UInt8) { for r in y ..< y + h { for q in x ..< x + w { p[r * Self.w + q] = c } } }
        for i in 0 ..< 14 { box(20 + i * 12, 14, 7, 10, ink) } // a headline
        box(560, 12, 16, 16, 120) // an icon of about the size of a target
        for (i, d) in String(hits).utf8.enumerated() { box(300 + i * 9, 14, 3 + Int(d) % 4, 10, ink) } // the counter
        if left == 0, ends { for r in 0 ..< 5 { for i in 0 ..< 20 { box(120 + i * 16, 100 + r * 30, 9, 12, ink) } }; box(280, 290, 80, 24, 60) } // the result, with a button
        if now >= comes { for t in at { for y in -t.r ... t.r { for x in -t.r ... t.r where x * x + y * y <= t.r * t.r { p[(t.y + y) * Self.w + t.x + x] = x * x + y * y <= t.r * t.r / 4 ? k.ring : k.fill } } } }
        return GreyPicture(width: Self.w, height: Self.h, pixels: p)
    }
    mutating func press(_ x: Int, _ y: Int) {
        now += Self.hold
        guard now >= comes, let i = at.firstIndex(where: { ($0.x - x) * ($0.x - x) + ($0.y - y) * ($0.y - y) <= $0.r * $0.r }) else { misses += 1; return }
        at.remove(at: i); hits += 1; left -= 1; now += Self.frame
        if pauseEvery > 0, hits % pauseEvery == 0 { comes = now + pauseMs }
        fill()
    }
}

@main struct Checks {
    static let patience = 4000
    static func play(_ name: String, _ make: Page, aside: Int = 0, min share: Double = 1, slowest: Int = 300) {
        var page = make; let all = page.left
        page.fill()
        guard var c = Chase(page.picture(), x: page.at[0].x + aside, y: page.at[0].y, game: true) else { return print("WRONG \(name): nothing found at the start") }
        c.begin(at: 0); page.press(c.start.x, c.start.y)
        var asked = page.now, sees = 0, real = 0.0, end = "patience", newOnes = 0
        loop: while page.now - asked < patience {
            page.now += Page.frame
            let p = page.picture(), t = Date(), s = c.see(p, at: page.now, since: page.now - asked)
            real += Date().timeIntervalSince(t) * 1000; sees += 1
            switch s {
            case .wait: continue
            case .over: end = "over"; break loop
            case let .press(x, y, _, new): if new { newOnes += 1 }; page.press(x, y); asked = page.now
            }
        }
        let used = max(1, asked), rate = page.hits * 60_000 / used
        let ok = Double(page.hits) >= Double(all) * share && page.misses <= max(1, all / 100) && rate >= slowest
        print(ok ? "right" : "WRONG", "\(name): \(page.hits) of \(all) hit, \(page.misses) missed, \(rate) a minute, ended by \(end), \(newOnes) new looks, \(String(format: "%.1f", real / Double(max(1, sees)))) ms a look")
    }
    /// Boxes that are alike and stay as they are: each is pressed once, and nothing else is.
    static func boxes() {
        var p = [UInt8](repeating: 240, count: 640 * 380), places: [(Int, Int)] = []
        for i in 0 ..< 6 { let y = 60 + i * 45; places.append((108, y + 8)); for r in 0 ..< 16 { for c in 0 ..< 16 { p[(y + r) * 640 + 100 + c] = r < 2 || c < 2 || r > 13 || c > 13 ? 40 : 200 } } }
        for r in 0 ..< 16 { for c in 0 ..< 16 { p[(60 + r) * 640 + 400 + c] = 90 } } // another thing of that size
        let picture = GreyPicture(width: 640, height: 380, pixels: p)
        guard var c = Chase(picture, x: places[0].0, y: places[0].1, game: false) else { return print("WRONG boxes: nothing found") }
        c.begin(at: 0)
        var ms = 0, since = 0, at = [c.start]
        while since < 4000 { ms += 17; since += 17; if case let .press(x, y, _, _) = c.see(picture, at: ms, since: since) { at.append((x, y)); since = 0 } }
        let each = places.allSatisfy { q in at.filter { abs($0.x - q.0) <= 2 && abs($0.y - q.1) <= 2 }.count == 1 }
        print(at.count == 6 && each ? "right" : "WRONG", "boxes that are alike: \(at.count) presses on 6 boxes")
        print(Chase(GreyPicture(width: 640, height: 380, pixels: [UInt8](repeating: 240, count: 640 * 380)), x: 300, y: 200, game: true) == nil ? "right" : "WRONG", "an empty page has nothing to follow")
    }
    static func main() {
        boxes()
        for n in [10, 100, 1000] { play("\(n) in random places", Page(n)) }
        play("pointed at 24 points beside it", Page(30), aside: 26)
        var p = Page(1000); p.together = 5; play("five at a time", p)
        p = Page(200); p.cells = 5; play("five places, often the same one twice", p, slowest: 200)
        let dark: (back: UInt8, fill: UInt8, ring: UInt8) = (25, 200, 60)
        p = Page(200); p.looks.append(dark); p.swaps = true; play("moving between two pictures", p, slowest: 200)
        p = Page(100); p.pauseEvery = 25; p.pauseMs = 3000; play("a pause of 3 s after every 25", p, slowest: 150)
        p = Page(100); p.looks.append(dark); p.turnAt = 90; play("another look for the last 10", p)
        p = Page(200); p.grows = true; play("large and small ones", p, slowest: 150)
        p = Page(20); p.ends = false; play("a page that stays empty at the end", p)
    }
}
