// A pattern shown once is seen in its order (native/Sources/OSDNativeSupport/Flashes.swift).
import Foundation

@main struct Checks {
    static let w = 120, h = 90
    /// Blue ground, a 3 × 3 board of darker squares, those in `lit` white by so much, and a line of text that can differ.
    static func board(_ lit: [Int: Double], text: Int = 3, ground: UInt8 = 40) -> ColourPicture {
        var p = [UInt8](repeating: 255, count: w * h * 4)
        func put(_ x: Int, _ y: Int, _ c: (UInt8, UInt8, UInt8)) { let k = (y * w + x) * 4; p[k] = c.0; p[k + 1] = c.1; p[k + 2] = c.2 }
        for y in 0 ..< h { for x in 0 ..< w { put(x, y, (ground, 130, 210)) } }
        for n in 0 ..< 9 { let a = lit[n] ?? 0, up = { (v: Double) in UInt8(v + (255 - v) * a) }; for y in 0 ..< 18 { for x in 0 ..< 18 { put(30 + (n % 3) * 22 + x, 20 + (n / 3) * 22 + y, (up(30), up(100), up(170))) } } }
        for x in 0 ..< text * 4 { for y in 6 ..< 10 { put(30 + x, y, (255, 255, 255)) } }
        return ColourPicture(width: w, height: h, pixels: p)
    }
    static func square(_ s: Flashes.Spot) -> Int { (s.y - 20) / 22 * 3 + (s.x - 30) / 22 }
    static func main() {
        var failed = 0
        func expect(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("FAIL \(what)") } }
        func watch(_ frames: [ColourPicture]) -> [Int]? { var f = Flashes(); for (i, p) in frames.enumerated() { f.see(p, at: i * 33) }; return f.spots()?.map(square) }
        // one after the other, with fading, the same square twice
        var film = [board([:]), board([:])]
        for n in [4, 0, 8, 8, 2] { film += [board([n: 0.4]), board([n: 1]), board([n: 1]), board([n: 0.5]), board([:]), board([:])] }
        expect(watch(film) == [4, 0, 8, 8, 2], "in order: \(String(describing: watch(film)))")
        expect(watch(Array(film.dropFirst(3))) == [4, 0, 8, 8, 2], "begun in the middle of the first flash")
        // several at once, and the text that changes beside them is no part of it
        let once = [board([:], text: 3), board([1: 1, 5: 1, 6: 1], text: 4), board([1: 1, 5: 1, 6: 1], text: 4), board([:], text: 4)]
        expect(watch(once) == [1, 5, 6], "at once: \(String(describing: watch(once)))")
        // two that follow without a pause between them
        expect(watch([board([:]), board([3: 1]), board([3: 0.4, 7: 0.6]), board([7: 1]), board([:])]) == [3, 7], "one goes while the next one comes")
        expect(watch([board([:]), board([:])]) == [], "nothing happened")
        expect(watch([board([:], ground: 40), board([:], ground: 220)]) == nil, "another picture altogether")
        // one's own last press is still lit at the first look, then the new pattern comes
        var own = Flashes(); for (i, p) in [board([5: 1]), board([5: 0.5]), board([:]), board([2: 1]), board([:]), board([5: 1]), board([:])].enumerated() { own.see(p, at: i * 100) }
        expect(own.spots(fresh: true)?.map(square) == [2, 5], "the answer to one's own press is left out: \(String(describing: own.spots(fresh: true)?.map(square)))")
        // the answers to one's own last presses come a moment after the first look; the pattern may begin with one of the same squares
        var late = Flashes(own: [(x: 61, y: 51), (x: 83, y: 29)]); for (i, p) in [board([:]), board([4: 1]), board([4: 1, 2: 1]), board([2: 1]), board([:]), board([:]), board([4: 1]), board([:]), board([7: 1]), board([:])].enumerated() { late.see(p, at: i * 100) }
        expect(late.spots(fresh: true)?.map(square) == [4, 7], "late answers are left out: \(String(describing: late.spots(fresh: true)?.map(square)))")
        // how long to wait: the rhythm of the pattern, longer while something is lit, long when only one was seen
        func patience(_ frames: [(Int, ColourPicture)]) -> Int { var f = Flashes(); for (at, p) in frames { f.see(p, at: at) }; return f.patience(fresh: false) }
        expect(patience([(0, board([:])), (100, board([1: 1])), (400, board([:]))]) == 1500, "one flash")
        expect(patience([(0, board([:])), (100, board([1: 1])), (400, board([:])), (1100, board([2: 1])), (1400, board([:]))]) == 1600, "a slow rhythm")
        expect(patience([(0, board([:])), (100, board([1: 1, 2: 1]))]) == 4000, "still lit")
        expect(patience([(0, board([:], text: 3)), (100, board([1: 1], text: 4)), (400, board([:], text: 4))]) == 1500, "a text that changed is not something lit")
        var f = Flashes(); f.see(board([:]), at: 0); expect(!f.see(board([:]), at: 33) && f.see(board([2: 1]), at: 66) && f.lastChange == 66, "only changes are kept")
        // what it costs
        let began = Date(); for _ in 0 ..< 100 { _ = film[2].share(from: film[0]) }; print("one look: \(Int(Date().timeIntervalSince(began) * 10_000)) µs")
        print(failed == 0 ? "all checks passed" : "\(failed) failed")
    }
}
