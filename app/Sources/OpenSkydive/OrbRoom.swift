// Where the orb is in nobody's way: the room on the screen, worked out from a picture of it, and which free place to take.
// Everything here is plain arithmetic in points from the top left of the screen, the same on every Mac and for every size.
import CoreGraphics
import Foundation

/// What of the screen has something on it: every edge of a letter, an icon, a button or a window counts, an even area does not.
struct OrbRoom {
    let width: Int, height: Int
    /// Per row, how many busy points lie left of a column.
    private let sums: [Int32]
    /// A step in colour between two neighbouring points that the eye takes for an edge.
    private static let edge = 14
    /// Busy points a place may still have under it: a faint speck is nothing to cover.
    static let specks = 4

    /// `rgba`: four bytes a point, row by row.
    init(rgba: UnsafePointer<UInt8>, width: Int, height: Int, rowBytes: Int) {
        var sums = [Int32](repeating: 0, count: (width + 1) * height)
        sums.withUnsafeMutableBufferPointer { out in
            for y in 0..<height {
                let row = rgba + y * rowBytes, up = y > 0 ? row - rowBytes : row
                var n: Int32 = 0
                for x in 0..<width {
                    let p = x * 4, q = x > 0 ? p - 4 : p
                    var most = 0
                    for c in 0..<3 { most = max(most, abs(Int(row[p + c]) - Int(row[q + c])), abs(Int(row[p + c]) - Int(up[p + c]))) }
                    if most > Self.edge { n += 1 }
                    out[y * (width + 1) + x + 1] = n
                }
            }
        }
        (self.width, self.height, self.sums) = (width, height, sums)
    }

    /// Busy points inside a circle; what lies outside the picture counts as busy.
    func busy(at c: CGPoint, radius: CGFloat) -> Int {
        let cx = Int(c.x.rounded()), cy = Int(c.y.rounded()), r = Int(radius)
        guard cx - r >= 0, cy - r >= 0, cx + r < width, cy + r < height else { return .max }
        var n = 0
        for dy in -r...r {
            let half = Int(Double(r * r - dy * dy).squareRoot()), row = (cy + dy) * (width + 1)
            n += Int(sums[row + cx + half + 1] - sums[row + cx - half])
        }
        return n
    }

    func free(_ c: CGPoint, _ radius: CGFloat) -> Bool { busy(at: c, radius: radius) <= Self.specks }
}

/// What an app has had where, over the pictures taken of it: a place that was never needed is better than one that is empty just now.
struct OrbMemory {
    private static let cell: CGFloat = 16
    private var used: [Int: Int] = [:], looks = 0

    mutating func note(_ room: OrbRoom) {
        looks += 1
        for y in 0..<Int(CGFloat(room.height) / Self.cell) {
            for x in 0..<Int(CGFloat(room.width) / Self.cell) {
                let c = CGPoint(x: (CGFloat(x) + 0.5) * Self.cell, y: (CGFloat(y) + 0.5) * Self.cell)
                if room.busy(at: c, radius: Self.cell / 2 - 1) > OrbRoom.specks { used[y << 16 | x, default: 0] += 1 }
            }
        }
        // The last dozen looks count: an app that has changed its layout is learned anew.
        if looks > 12 { looks /= 2; used = used.mapValues { $0 / 2 }.filter { $0.value > 0 } }
    }

    /// 0 (never needed) to 1 (always had something).
    func share(at c: CGPoint, radius full: CGFloat) -> CGFloat {
        guard looks > 0 else { return 0 }
        let radius = max(1, full - Self.cell * 0.75) // a cell it only touches is its neighbour's
        var most = 0
        for y in Int((c.y - radius) / Self.cell)...Int((c.y + radius) / Self.cell) {
            for x in Int((c.x - radius) / Self.cell)...Int((c.x + radius) / Self.cell) { most = max(most, used[y << 16 | x] ?? 0) }
        }
        return CGFloat(most) / CGFloat(looks)
    }
}

/// What the app itself says is at a place.
enum OrbUnder { case nothing, content, control }

struct OrbChoice {
    /// Its home in the corner, and where its centre may be at all.
    var home: CGPoint, area: CGRect
    /// The orb with a little air round it; and the orb itself, for a place it already has.
    var radius: CGFloat, tight: CGFloat
    /// How much further from home than the nearest free place it may stay, for the sake of not moving.
    static let calm: CGFloat = 90
    /// How far it goes to avoid a text, a table or a page: something may come there any moment.
    private static let contentCost: CGFloat = 40, usedCost: CGFloat = 110
    private static let step: CGFloat = 6, apart: CGFloat = 22

    /// The place to take: home whenever it is free, else the one it has, else the one it had in this app, else the nearest free one.
    /// Nil when nothing is free: then it does not move for nothing.
    func pick(in room: OrbRoom, now: CGPoint, before: CGPoint?, memory: OrbMemory, under: (CGPoint) -> OrbUnder) -> CGPoint? {
        // Text, a table or a page under it is no reason to leave home: it scrolls and changes all the time. A button is; and so is something
        // drawn there that the app does not explain, which may be one.
        switch under(home) {
        case .content: return home
        case .nothing where room.free(home, tight): return home
        default: break
        }
        let best = nearest(in: room, memory: memory, under: under), limit = best.map { far($0) + Self.calm } ?? .infinity
        for p in [now, before].compactMap({ $0 }) where area.contains(p) && far(p) <= limit && room.free(p, tight) && under(p) != .control { return p }
        return best
    }

    private func far(_ p: CGPoint) -> CGFloat { hypot(p.x - home.x, p.y - home.y) }

    private func nearest(in room: OrbRoom, memory: OrbMemory, under: (CGPoint) -> OrbUnder) -> CGPoint? {
        var free: [(CGPoint, CGFloat)] = []
        for y in stride(from: area.minY, through: area.maxY, by: Self.step) {
            for x in stride(from: area.minX, through: area.maxX, by: Self.step) {
                let p = CGPoint(x: x, y: y)
                if room.free(p, radius) { free.append((p, far(p) + Self.usedCost * memory.share(at: p, radius: radius))) }
            }
        }
        free.sort { $0.1 < $1.1 }
        var best: (CGPoint, CGFloat)?, asked: [CGPoint] = []
        for (p, cost) in free {
            if let best, cost >= best.1 { break }
            if asked.count >= 40 { break }
            if asked.contains(where: { hypot($0.x - p.x, $0.y - p.y) < Self.apart }) { continue }
            asked.append(p)
            switch under(p) {
            case .control: continue
            case .content: if best == nil || cost + Self.contentCost < best!.1 { best = (p, cost + Self.contentCost) }
            case .nothing: best = (p, cost)
            }
        }
        return best?.0
    }
}
