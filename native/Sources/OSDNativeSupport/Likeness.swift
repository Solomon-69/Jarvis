import CoreGraphics
import Foundation

/// A picture in grey, one byte per pixel, and the search for a small piece of it: how the hands find the same thing again after it has
/// moved, without asking an AI in between.
public struct GreyPicture: Sendable {
    public let width: Int, height: Int
    public let pixels: [UInt8]

    public init(width: Int, height: Int, pixels: [UInt8]) {
        precondition(pixels.count == width * height)
        self.width = width; self.height = height; self.pixels = pixels
    }

    /// The square piece around a point, moved inward at the edges, and where its middle is in it.
    public func piece(around x: Int, _ y: Int, reach: Int) -> GreyPicture? {
        let side = 2 * reach + 1
        guard side <= width, side <= height, x >= 0, y >= 0, x < width, y < height else { return nil }
        let x0 = min(max(x - reach, 0), width - side), y0 = min(max(y - reach, 0), height - side)
        var out = [UInt8](); out.reserveCapacity(side * side)
        for r in y0 ..< y0 + side { out.append(contentsOf: pixels[r * width + x0 ..< r * width + x0 + side]) }
        return GreyPicture(width: side, height: side, pixels: out)
    }

    /// How much its pixels differ from each other: a flat area has nothing to be known by.
    public var contrast: Double {
        let mean = pixels.reduce(0.0) { $0 + Double($1) } / Double(pixels.count)
        return (pixels.reduce(0.0) { $0 + (Double($1) - mean) * (Double($1) - mean) } / Double(pixels.count)).squareRoot()
    }

    /// The mean difference between `piece` and what is here with its middle at (x, y); nil when it would hang over the edge.
    public func difference(_ piece: GreyPicture, atX x: Int, _ y: Int, step: Int = 1, giveUpAt most: Int = .max) -> Int? {
        let r = piece.width / 2, x0 = x - r, y0 = y - r
        guard x0 >= 0, y0 >= 0, x0 + piece.width <= width, y0 + piece.height <= height else { return nil }
        var sum = 0, seen = 0
        return pixels.withUnsafeBufferPointer { here in piece.pixels.withUnsafeBufferPointer { there in
            var j = 0
            while j < piece.height {
                var i = 0
                let a = (y0 + j) * width + x0, b = j * piece.width
                while i < piece.width { sum += abs(Int(here[a + i]) - Int(there[b + i])); seen += 1; i += step }
                if most != .max, sum > most * ((piece.width + step - 1) / step) * ((piece.height + step - 1) / step) { return nil }
                j += step
            }
            return sum / max(1, seen)
        } }
    }

    /// The place that looks most like `piece`, away from the places in `not`; nil when nothing looks like it.
    public func find(_ piece: GreyPicture, not taken: [(x: Int, y: Int)] = [], limit: Int = 14) -> (x: Int, y: Int, difference: Int)? {
        let r = piece.width / 2
        guard width > piece.width, height > piece.height else { return nil }
        func free(_ x: Int, _ y: Int) -> Bool { !taken.contains { abs($0.x - x) <= r && abs($0.y - y) <= r } }
        var best: (x: Int, y: Int, difference: Int)?
        // Roughly first, every second place, with room for being half a place off; then exactly around the best one. A large piece is not looked at pixel by
        // pixel. The rows from the middle outwards: at its edge a piece looks like the empty page, so most places are given up after one or two rows.
        let side = piece.width, coarse = Swift.max(3, side / 12), cols = Array(stride(from: 0, to: side, by: coarse)), rows = cols.sorted { abs($0 - r) < abs($1 - r) }, all = cols.count * cols.count
        pixels.withUnsafeBufferPointer { here in piece.pixels.withUnsafeBufferPointer { there in
            search: for y in stride(from: r, to: height - r, by: 2) {
                for x in stride(from: r, to: width - r, by: 2) {
                    let most = Swift.min(best?.difference ?? .max, limit * 2 + 6) * all, corner = (y - r) * width + x - r
                    var sum = 0
                    for j in rows {
                        let a = corner + j * width, b = j * side
                        var i = 0
                        while i < side { sum += abs(Int(here[a + i]) - Int(there[b + i])); i += coarse }
                        if sum > most { break }
                    }
                    guard sum <= most, sum / all < best?.difference ?? .max, free(x, y) else { continue }
                    best = (x, y, sum / all)
                    if sum / all <= 1 { break search } // it cannot look more like it
                }
            }
        } }
        guard let rough = best else { return nil }
        best = nil
        for y in rough.y - 2 ... rough.y + 2 {
            for x in rough.x - 2 ... rough.x + 2 {
                if let d = difference(piece, atX: x, y), d < best?.difference ?? .max { best = (x, y, d) }
            }
        }
        return best.flatMap { $0.difference <= limit ? $0 : nil }
    }
}
