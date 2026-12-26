// The same thing found again after it moved (native/Sources/OSDNativeSupport/Likeness.swift).
import Foundation

@main struct Checks {
    /// A field with some noise, a cross at (x, y) and a ring somewhere else.
    static func field(_ cross: (Int, Int)?) -> GreyPicture {
        let w = 200, h = 120
        var p = [UInt8](repeating: 0, count: w * h)
        for i in p.indices { p[i] = UInt8(90 + (i &* 7919) % 5) }
        if let (cx, cy) = cross { for d in -8 ... 8 { for t in 0 ... 1 { p[(cy + d) * w + cx + t] = 240; p[(cy + t) * w + cx + d] = 240 } } }
        for a in stride(from: 0.0, to: 6.28, by: 0.05) { p[(60 + Int(8 * sin(a))) * w + 100 + Int(8 * cos(a))] = 230 }
        return GreyPicture(width: w, height: h, pixels: p)
    }
    static func main() {
        var failed = 0
        func expect(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("FAIL \(what)") } }
        let piece = field((40, 40)).piece(around: 40, 40, reach: 11)!
        for at in [(41, 90), (100, 25), (22, 22), (170, 100)] {
            let hit = field(at).find(piece)
            expect(hit?.x == at.0 && hit?.y == at.1, "moved to \(at), found \(String(describing: hit))")
        }
        expect(field(nil).find(piece, limit: 6) == nil, "a ring is no cross")
        expect(field((60, 60)).find(piece, not: [(60, 60)], limit: 6) == nil, "a place that is taken does not count")
        expect(field(nil).piece(around: 40, 90, reach: 11)!.contrast < 6, "a flat place has nothing to be known by")
        expect(piece.contrast > 6, "a cross has")
        let big = GreyPicture(width: 735, height: 400, pixels: (0 ..< 735 * 400).map { UInt8(90 + ($0 &* 7919) % 50) }), t = Date()
        _ = big.find(piece)
        print(String(format: "%.1f ms for a whole window", Date().timeIntervalSince(t) * 1000))
        print(failed == 0 ? "all checks passed" : "\(failed) failed")
    }
}
