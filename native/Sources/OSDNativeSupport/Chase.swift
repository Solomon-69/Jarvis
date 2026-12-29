import Foundation

/// Which thing to press next, seen from pictures alone: no window, no clock of its own, so it can be tested with made-up pictures
/// (test/fixtures/chase-checks.swift). It goes on for as long as targets come. Until 29 Dec 2026 it knew one look and one place: a target that came
/// up again where the last one had been, was drawn anew, or came after a pause ended the whole row, and an AI had to look again (3 to 10 s).
/// All places are pixels of the grey picture.
public struct Chase: Sendable {
    public typealias Place = (x: Int, y: Int)
    public enum Seen: Equatable, Sendable {
        /// Nothing to press in this picture.
        case wait
        /// Press here. `fresh`: it was not there at the last press. `new`: it looks unlike everything pressed so far, so what lies there has to be checked.
        case press(x: Int, y: Int, fresh: Bool, new: Bool)
        /// Another page with words of its own stands there, and no target: the game has ended.
        case over
    }
    /// Something that stands out from what is around it.
    struct Blob { var x0: Int, y0: Int, x1: Int, y1: Int, count: Int, core: Int
        var w: Int { x1 - x0 + 1 }; var h: Int { y1 - y0 + 1 }; var x: Int { (x0 + x1) / 2 }; var y: Int { (y0 + y1) / 2 }
        var round: Bool { w >= 5 && h >= 5 && w <= 2 * h && h <= 2 * w && count * 3 >= w * h } // a ring counts too
    }
    private struct Look { let piece: GreyPicture; let size: Int, core: Int, back: Int }
    /// `trial`: a look that is only known for sure once the press has made it vanish.
    private struct Pressed { let x: Int, y: Int, at: Int, look: Look; var times = 1, trial = false }

    static let reach = 11, most = 60, snap = 30, same = 14, minContrast = 6.0, edge = 12
    /// A press needs a moment to show; then a thing that is still there counts as done, or, where targets jump, is pressed once more.
    static let goneMs = 250, againMs = 350, tries = 5
    /// The very first press may be lost too, or the second target comes where the first one was.
    static let firstMs = 600
    /// So long the known look has to be missing before another one is taken, so long a page without targets has to stand, and so many new things (letters,
    /// mostly) make it another page.
    static let otherMs = 120, overMs = 1500, things = 8, looks = 4, fruitless = 3

    private var known: [Look]
    private var pressed: [Pressed] = [], clutter: Set<Int> = []
    private var before: GreyPicture // how it looked at the last press
    private let game: Bool
    private var last: Place, gone = 0, tried = 0, waiting: Place?
    /// Where the thing is that was pointed at: its own middle, when the point was a little beside it.
    public let start: (x: Int, y: Int)

    /// Learns the thing at a point; nil when there is nothing within reach of it. `game`: targets are to be hit. Without it only what looks the same is pressed,
    /// each place once: boxes or buttons that are alike.
    public init?(_ picture: GreyPicture, x: Int, y: Int, game: Bool) {
        guard x >= 0, y >= 0, x < picture.width, y < picture.height else { return nil }
        let all = picture.blobs(back: picture.common(around: x, y), edge: Self.edge)
        func off(_ b: Blob) -> Int { max(b.x0 - x, x - b.x1, b.y0 - y, y - b.y1, 0) }
        let near = all.filter { $0.round && $0.w <= 2 * Self.most && $0.h <= 2 * Self.most && off($0) <= Self.snap }.min { off($0) < off($1) }
        let plain = picture.piece(around: x, y, reach: Self.reach), clear = (plain?.contrast ?? 0) > Self.minContrast
        // A point beside the target finds it: 24 of 45 rows ended there with an error, and a new look at the page took 3 s (27 to 29 Dec 2026).
        if let b = near, off(b) == 0 || !clear, let look = Self.look(picture, b) { known = [look]; start = (b.x, b.y) }
        else if clear, let plain { known = [Look(piece: plain, size: 0, core: 0, back: picture.common(around: x, y))]; start = (x, y) }
        else { return nil }
        last = start
        self.game = game
        before = picture
        for b in all where (picture.difference(known[0].piece, atX: b.x, b.y) ?? .max) > Self.same { clutter.formUnion(Self.keys(b)) }
    }

    private static func look(_ p: GreyPicture, _ b: Blob) -> Look? {
        let r = min(max(reach, max(b.w, b.h) / 2 + 2), most)
        guard let piece = p.piece(around: b.x, b.y, reach: r), piece.contrast > minContrast else { return nil }
        return Look(piece: piece, size: max(b.w, b.h), core: b.core, back: p.common(around: b.x, b.y))
    }
    /// A thing that stands still may be drawn a pixel further on.
    private static func key(_ x: Int, _ y: Int) -> Int { (y / 4) * 100_000 + x / 4 }
    private static func keys(_ b: Blob) -> [Int] { [-2, 2].flatMap { dy in [-2, 2].map { key(max(0, b.x + $0), max(0, b.y + dy)) } } }
    private func isClutter(_ b: Blob) -> Bool { clutter.contains(Self.key(b.x, b.y)) }

    /// Targets come and go here: what was pressed vanished.
    private var jumps: Bool { game && gone > 0 }

    /// One picture, `ms` after the row began, with the ms since the last press.
    public mutating func see(_ p: GreyPicture, at ms: Int, since: Int) -> Seen {
        for place in pressed where (p.difference(place.look.piece, atX: place.x, place.y) ?? .max) > Self.same {
            gone += 1
            guard place.trial else { continue }
            tried = 0
            known.append(place.look)
            if known.count > Self.looks { known.remove(at: 1) } // the first one stays
        }
        pressed.removeAll { (p.difference($0.look.piece, atX: $0.x, $0.y) ?? .max) > Self.same }
        let still = pressed.contains { ms - $0.at < Self.goneMs }
        // Another one while the last is still going: only where they are known to vanish. Else the press may change the page first.
        if still, !jumps { return .wait }
        let taken = pressed.map { Place($0.x, $0.y) }
        for look in known.reversed() {
            if let hit = p.find(look.piece, not: taken, limit: Self.same) { return found(p, hit.x, hit.y, look, trial: false, ms) }
        }
        // It came up again in the very same place, or the press was lost.
        let after = gone == 0 ? Self.firstMs : Self.againMs
        if game, pressed.count <= max(1, gone / 2), let i = pressed.firstIndex(where: { !$0.trial && ms - $0.at >= after && $0.times < Self.tries }) {
            let was = pressed.remove(at: i)
            pressed.append(Pressed(x: was.x, y: was.y, at: ms, look: was.look, times: was.times + 1))
            last = (was.x, was.y)
            return .press(x: was.x, y: was.y, fresh: true, new: false)
        }
        guard jumps, !still, since >= Self.otherMs, known[0].size > 0 else { return .wait }
        return other(p, ms, since)
    }

    /// Nothing looks like what was pressed: a target that grows, shrinks or is drawn anew; or the end.
    private mutating func other(_ p: GreyPicture, _ ms: Int, _ since: Int) -> Seen {
        let back = p.common(around: last.x, last.y), sizes = known.map(\.size)
        let fresh = p.blobs(back: back, edge: Self.edge).filter { b in !isClutter(b) && !pressed.contains { abs($0.x - b.x) <= b.w / 2 && abs($0.y - b.y) <= b.h / 2 } }
        func fits(_ b: Blob, _ times: Int) -> Bool { b.round && max(b.w, b.h) * times >= sizes.min()! && max(b.w, b.h) <= sizes.max()! * times }
        // The colours it had, only larger or smaller.
        let alike = fresh.filter { b in fits(b, 4) && known.contains { abs($0.core - b.core) <= Self.same && abs($0.back - back) <= Self.same } }
        if alike.isEmpty, fresh.count > Self.things { waiting = nil; return since >= Self.overMs ? .over : .wait }
        let new = alike.isEmpty ? fresh.filter { fits($0, 2) } : []
        guard let b = (alike + new).max(by: { $0.count < $1.count }), !alike.isEmpty || tried < Self.fruitless else { waiting = nil; return .wait }
        // Twice in the same place: not while it still slides or fades in. One that never stands still is pressed where it is.
        let steady = waiting.map { abs($0.x - b.x) <= 2 && abs($0.y - b.y) <= 2 } ?? false
        waiting = (b.x, b.y)
        guard steady || (!alike.isEmpty && since > 2 * Self.otherMs), let look = Self.look(p, b) else { return .wait }
        waiting = nil
        if alike.isEmpty { tried += 1 }
        return found(p, b.x, b.y, look, trial: alike.isEmpty, ms)
    }

    private mutating func found(_ p: GreyPicture, _ x: Int, _ y: Int, _ look: Look, trial: Bool, _ ms: Int) -> Seen {
        let fresh = (before.difference(look.piece, atX: x, y) ?? .max) > Self.same
        before = p
        pressed.append(Pressed(x: x, y: y, at: ms, look: look, trial: trial))
        last = (x, y)
        return .press(x: x, y: y, fresh: fresh, new: trial)
    }

    /// The first press, at `start`.
    public mutating func begin(at ms: Int) { pressed.append(Pressed(x: start.x, y: start.y, at: ms, look: known[0])) }
}

extension GreyPicture {
    /// The most frequent grey around a point: what lies behind the things there.
    func common(around x: Int, _ y: Int, reach: Int = 90) -> Int {
        var count = [Int](repeating: 0, count: 64)
        for r in Swift.max(0, y - reach) ..< Swift.min(height, y + reach) { for c in Swift.max(0, x - reach) ..< Swift.min(width, x + reach) { count[Int(pixels[r * width + c]) / 4] += 1 } }
        let two = (0 ..< 64).map { count[$0] + ($0 < 63 ? count[$0 + 1] : 0) }
        return (two.indices.max { two[$0] < two[$1] } ?? 0) * 4 + 4
    }

    /// Everything that stands out from `back` by more than `edge`, joined together where it touches.
    func blobs(back: Int, edge: Int) -> [Chase.Blob] {
        var seen = [Bool](repeating: false, count: pixels.count), out: [Chase.Blob] = [], stack: [Int] = []
        pixels.withUnsafeBufferPointer { p in seen.withUnsafeMutableBufferPointer { seen in
            for from in 0 ..< p.count where !seen[from] && abs(Int(p[from]) - back) > edge {
                var b = Chase.Blob(x0: width, y0: height, x1: 0, y1: 0, count: 0, core: 0)
                seen[from] = true; stack.append(from)
                while let i = stack.popLast() {
                    let x = i % width, y = i / width
                    b.x0 = Swift.min(b.x0, x); b.x1 = Swift.max(b.x1, x); b.y0 = Swift.min(b.y0, y); b.y1 = Swift.max(b.y1, y); b.count += 1
                    for (ok, n) in [(x > 0, i - 1), (x < width - 1, i + 1), (y > 0, i - width), (y < height - 1, i + width)] where ok && !seen[n] && abs(Int(p[n]) - back) > edge { seen[n] = true; stack.append(n) }
                }
                if b.count >= 4 { b.core = Int(p[b.y * width + b.x]); out.append(b) }
            }
        } }
        return out
    }
}
