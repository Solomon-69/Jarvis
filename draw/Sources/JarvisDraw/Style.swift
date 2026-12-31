// The manner a picture is painted in, as it comes from the service (src/drawing/style.js): numbers and colours, each kept within what it means.
import Foundation
import Painter

extension PainterStyle {
    init(_ a: [String: Any]) {
        func part(_ name: String, _ other: Double, _ most: Double = 1) -> Float { Float(min(most, max(0, (a[name] as? NSNumber)?.doubleValue ?? other))) }
        func colour(_ any: Any?) -> UInt32? { (any as? String).flatMap { UInt32($0.replacingOccurrences(of: "#", with: ""), radix: 16) }.map { $0 & 0xffffff } }
        self.init()
        smooth = part("smooth", 0.3)
        steps = Int32(min(12, max(0, (a["steps"] as? NSNumber)?.intValue ?? 0)))
        colourful = part("colourful", 1, 3)
        contrast = part("contrast", 1, 2.5)
        bright = part("bright", 1, 2)
        let colours = (a["palette"] as? [Any] ?? []).compactMap(colour).prefix(10)
        withUnsafeMutableBytes(of: &palette) { let p = $0.bindMemory(to: UInt32.self); for (i, c) in colours.enumerated() { p[i] = c } }
        palettes = Int32(colours.count)
        pull = colours.isEmpty ? 0 : part("pull", 0.5)
        let kinds: [String: Character] = ["shapes": "s", "dashes": "d", "dots": "o", "hatching": "h", "blocks": "b"]
        mark = CChar(kinds[a["mark"] as? String ?? ""]?.asciiValue ?? Character("d").asciiValue!)
        size = part("size", 0.4)
        length = part("length", 0.5)
        cover = part("cover", 0.8)
        vary = part("vary", 0.2)
        form = part("form", 0.8)
        swirl = part("swirl", 0)
        straight = part("straight", 0)
        angle = Float((a["angle"] as? NSNumber)?.doubleValue ?? 0)
        paper = colour(a["paper"]) ?? 0xf6f1e6
        outline = part("outline", 0)
        ink = colour(a["ink"]) ?? 0x1c1a18
    }
    /// The same manner with smaller marks: a place that is to have more detail.
    var finer: PainterStyle { var s = self; s.size *= 0.5; s.length *= 0.7; return s }
}
