import Foundation

/// A small picture in colour, four bytes per pixel, for seeing what lights up, blinks or changes.
public struct ColourPicture: Sendable, Equatable {
    public let width: Int, height: Int
    public let pixels: [UInt8]
    public init(width: Int, height: Int, pixels: [UInt8]) {
        precondition(pixels.count == width * height * 4)
        self.width = width; self.height = height; self.pixels = pixels
    }

    /// Where a colour channel differs by more than `limit`.
    public func changed(from other: ColourPicture, limit: Int = 26) -> [Bool] {
        guard width == other.width, height == other.height else { return [Bool](repeating: true, count: width * height) }
        var out = [Bool](repeating: false, count: width * height)
        pixels.withUnsafeBufferPointer { a in other.pixels.withUnsafeBufferPointer { b in
            for i in 0 ..< out.count {
                let k = i * 4
                out[i] = max(abs(Int(a[k]) - Int(b[k])), abs(Int(a[k + 1]) - Int(b[k + 1])), abs(Int(a[k + 2]) - Int(b[k + 2]))) > limit
            }
        } }
        return out
    }
    /// How much of the picture that is, 0 to 1.
    public func share(from other: ColourPicture) -> Double { Double(changed(from: other).count { $0 }) / Double(max(1, width * height)) }
}

/// Things that lit up and went out again, in the order in which they did: a pattern that is shown once and has to be repeated.
/// What the picture looks like at rest in the end counts as normal, so it does not matter whether the watching began in the middle.
public struct Flashes: Sendable {
    public struct Spot: Sendable, Equatable { public let x: Int, y: Int, width: Int, height: Int, area: Int; public let at: Int }
    private var frames: [(at: Int, picture: ColourPicture)] = []
    private static let least = 12, most = 400
    public init() {}

    public var count: Int { frames.count }
    public var lastChange: Int { frames.last?.at ?? 0 }
    /// The longest time between two changes so far: the pause that belongs to the pattern.
    public var longestPause: Int { zip(frames.dropFirst(), frames.dropFirst(2)).map { $1.at - $0.at }.max() ?? 0 }

    /// Takes a picture seen `at` ms after the beginning; true when it differs from the one before.
    @discardableResult public mutating func see(_ picture: ColourPicture, at: Int) -> Bool {
        if let last = frames.last, last.picture.share(from: picture) < 0.0004 { return false }
        if frames.count < Self.most { frames.append((at, picture)) }
        return true
    }

    /// The spots in their order, or nil when the picture as a whole became another one.
    public func spots() -> [Spot]? {
        guard let rest = frames.last?.picture else { return [] }
        var lit: [(spot: Spot, last: Int)] = [], done: [Spot] = []
        for (n, frame) in frames.enumerated() {
            let mask = frame.picture.changed(from: rest)
            if mask.count(where: { $0 }) > mask.count * 7 / 10 { continue } // a flash of the whole page between two rounds
            let now = Self.islands(mask, width: rest.width, height: rest.height)
            var still: [(spot: Spot, last: Int)] = []
            for island in now {
                if let i = lit.firstIndex(where: { abs($0.spot.x - island.x) <= max(2, island.width / 3) && abs($0.spot.y - island.y) <= max(2, island.height / 3) }) {
                    let old = lit.remove(at: i).spot, bigger = island.area > old.area ? island : old // it fades in: the fullest moment counts
                    still.append((Spot(x: bigger.x, y: bigger.y, width: bigger.width, height: bigger.height, area: bigger.area, at: old.at), n))
                } else { still.append((Spot(x: island.x, y: island.y, width: island.width, height: island.height, area: island.area, at: frame.at), n)) }
            }
            done += lit.map(\.spot); lit = still
        }
        done += lit.map(\.spot)
        guard let largest = done.map(\.area).max() else { return frames.count > 1 && frames[0].picture.share(from: rest) > 0.7 ? nil : [] }
        return done.filter { $0.area * 10 >= largest * 4 }.sorted { ($0.at, $0.y / max(1, $0.height), $0.x) < ($1.at, $1.y / max(1, $1.height), $1.x) }
    }

    /// Connected areas of a mask, the very small ones left out.
    static func islands(_ mask: [Bool], width: Int, height: Int) -> [Spot] {
        var seen = mask.map { !$0 }, out: [Spot] = [], stack: [Int] = []
        for start in mask.indices where !seen[start] {
            seen[start] = true; stack = [start]
            var x0 = width, x1 = 0, y0 = height, y1 = 0, area = 0
            while let i = stack.popLast() {
                let x = i % width, y = i / width
                area += 1; x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y)
                for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                    let nx = x + dx, ny = y + dy
                    guard nx >= 0, ny >= 0, nx < width, ny < height else { continue }
                    let k = ny * width + nx
                    if !seen[k] { seen[k] = true; stack.append(k) }
                }
            }
            if area >= least { out.append(Spot(x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: x1 - x0 + 1, height: y1 - y0 + 1, area: area, at: 0)) }
        }
        return out
    }
}
