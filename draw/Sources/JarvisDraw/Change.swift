// Changes something in the picture that is drawn from, out of sight: a hat is put on, the sky gets darker, somebody smiles. What differs
// afterwards is painted over on the board (Hand.swift). One way for every wish: a list of small steps, places in hundredths of the picture.
import AppKit
import Painter
import Vision

struct Sheet {
    let w: Int, h: Int
    var c: [UInt8]
    var image: CGImage? {
        CGDataProvider(data: Data(c) as CFData).flatMap { CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 24, bytesPerRow: w * 3, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: [], provider: $0, decode: nil, shouldInterpolate: true, intent: .defaultIntent) }
    }
}

enum Change {
    struct Failed: Error { let why: String }
    typealias Step = [String: Any]

    /// `before`: the picture as it was before each change so far.
    static func apply(_ steps: [Step], to sheet: Sheet, before: [Sheet] = []) throws -> Sheet {
        var s = sheet
        for step in steps { try one(step, &s, before + [sheet]) }
        return s
    }

    private static func one(_ step: Step, _ s: inout Sheet, _ before: [Sheet]) throws {
        let what = step["do"] as? String ?? "", w = s.w, h = s.h
        let front = ["svg", "photo"].contains(what) && number(step, "behind") > 0 ? try region("subject", s) : nil
        switch what {
        case "svg":
            guard let words = step["svg"] as? String, let i = NSImage(data: Data(words.utf8)) else { throw Failed(why: "svg") }
            paint(&s, under: front) { c in
                let g = NSGraphicsContext(cgContext: c, flipped: false)
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current = g
                i.draw(in: NSRect(x: 0, y: 0, width: w, height: h))
                NSGraphicsContext.restoreGraphicsState()
            }
        case "photo":
            let box = try frame(step["box"], s), all = (step["pictures"] as? [String] ?? []).compactMap { Data(base64Encoded: $0) }.compactMap(cutOut)
            guard let best = all.max(by: { $0.good < $1.good }) else { throw Failed(why: "no clear photo") }
            let k = min(box.width / CGFloat(best.image.width), box.height / CGFloat(best.image.height)), size = CGSize(width: CGFloat(best.image.width) * k, height: CGFloat(best.image.height) * k)
            // It stands on the lower edge of its place, in the middle.
            let to = CGRect(x: box.midX - size.width / 2, y: box.maxY - size.height, width: size.width, height: size.height), image = lit(best.image, like: s, at: to, by: 0.35)
            paint(&s, under: front) { turned($0, to, number(step, "turn"), h) { $0.draw(image, in: $1) } }
        case "erase":
            let hole = grown(try region(step["place"], s), s.w, s.h, by: max(3, s.w / 160)).map { $0 > 0.08 ? UInt8(1) : 0 }
            guard hole.contains(1), hole.contains(0) else { throw Failed(why: "nothing to erase") }
            if restore(&s, hole, before) { break }
            _ = painter_fill(&s.c, hole, Int32(s.w), Int32(s.h))
        case "move":
            let place = try region(step["place"], s), from = bounds(place, s.w, s.h)
            guard let piece = cut(s, place, from) else { throw Failed(why: "nothing to move") }
            let k = step["scale"] == nil ? 1 : max(0.05, number(step, "scale")), size = CGSize(width: from.width * k, height: from.height * k)
            var at = CGPoint(x: from.midX, y: from.midY + (from.height - size.height) / 2) // bigger or smaller: its foot stays
            if let to = step["to"] as? [NSNumber], to.count == 2 { at = CGPoint(x: to[0].doubleValue / 100 * Double(s.w), y: to[1].doubleValue / 100 * Double(s.h)) }
            if number(step, "copy") == 0 { try one(["do": "erase", "place": step["place"] as Any], &s, before) }
            paint(&s) { turned($0, CGRect(x: at.x - size.width / 2, y: at.y - size.height / 2, width: size.width, height: size.height), number(step, "turn"), h) { $0.draw(piece, in: $1) } }
        case "colour":
            guard let code = step["to"] as? String, let to = UInt32(code.replacingOccurrences(of: "#", with: ""), radix: 16) else { throw Failed(why: "colour") }
            recolour(&s, try region(step["place"], s), [Float(to >> 16 & 255), Float(to >> 8 & 255), Float(to & 255)])
        case "light":
            let place = try region(step["place"] ?? "all", s), bright = Float(step["bright"] == nil ? 1 : number(step, "bright")), contrast = Float(step["contrast"] == nil ? 1 : number(step, "contrast")), full = Float(step["colourful"] == nil ? 1 : number(step, "colourful"))
            let tint = UInt32((step["tint"] as? String ?? "ffffff").replacingOccurrences(of: "#", with: ""), radix: 16) ?? 0xffffff, t = [Float(tint >> 16 & 255) / 255, Float(tint >> 8 & 255) / 255, Float(tint & 255) / 255]
            for i in 0..<s.w * s.h where place[i] > 0 {
                let p = (0..<3).map { Float(s.c[i * 3 + $0]) }, l = light(p)
                for c in 0..<3 { let v = ((l + (p[c] - l) * full - 128) * contrast + 128) * bright * t[c]; s.c[i * 3 + c] = byte(p[c] + (v - p[c]) * place[i]) }
            }
        case "background":
            let keep = try region("subject", s)
            guard let d = (step["pictures"] as? [String])?.compactMap({ Data(base64Encoded: $0) }).first, let new = NSBitmapImageRep(data: d)?.cgImage else { throw Failed(why: "no photo") }
            let k = max(CGFloat(s.w) / CGFloat(new.width), CGFloat(s.h) / CGFloat(new.height)), size = CGSize(width: CGFloat(new.width) * k, height: CGFloat(new.height) * k), old = s
            paint(&s) { $0.draw(new, in: CGRect(x: (CGFloat(w) - size.width) / 2, y: (CGFloat(h) - size.height) / 2, width: size.width, height: size.height)) }
            let (a, b) = (mean(old, keep.map { 1 - $0 }), mean(s, nil)) // the light of the new place falls on it a little
            for i in 0..<s.w * s.h where keep[i] > 0 { for c in 0..<3 { let v = Float(old.c[i * 3 + c]) * (1 + 0.25 * (min(1.6, max(0.5, b[c] / max(8, a[c]))) - 1)), u = Float(s.c[i * 3 + c]); s.c[i * 3 + c] = byte(u + (v - u) * keep[i]) } }
        case "face": try face(step, &s)
        default: throw Failed(why: "unknown step \(what)")
        }
    }

    /// What Jarvis itself had put there goes with its glow and its shadow: the picture from before comes back.
    private static func restore(_ s: inout Sheet, _ hole: [UInt8], _ before: [Sheet]) -> Bool {
        let size = hole.reduce(0) { $0 + Int($1) }
        for n in stride(from: before.count - 2, through: 0, by: -1) {
            let old = before[n], new = before[n + 1]
            var there = [Bool](repeating: false, count: hole.count), all = 0, mine = 0, later = 0
            for i in 0..<hole.count where (0..<3).contains(where: { abs(Int(old.c[i * 3 + $0]) - Int(new.c[i * 3 + $0])) > 1 }) {
                there[i] = true
                all += 1
                mine += Int(hole[i])
                if (0..<3).contains(where: { abs(Int(s.c[i * 3 + $0]) - Int(new.c[i * 3 + $0])) > 12 }) { later += 1 }
            }
            guard mine * 10 > size * 7, all < size * 6, later * 10 < all else { continue } // `later`: it has snowed since, so the old picture no longer fits
            for i in 0..<hole.count where there[i] || hole[i] > 0 { for c in 0..<3 { s.c[i * 3 + c] = old.c[i * 3 + c] } }
            return true
        }
        return false
    }

    // MARK: Places

    /// "all", "subject", "background", or corners [[x, y], …] in hundredths: how much each point belongs to it, 0 to 1.
    static func region(_ place: Any?, _ s: Sheet) throws -> [Float] {
        if let name = place as? String {
            if name == "all" { return [Float](repeating: 1, count: s.w * s.h) }
            guard let i = s.image, let m = subject(i, s.w, s.h) else { throw Failed(why: "no subject found") }
            return name == "background" ? m.map { 1 - $0 } : m
        }
        guard let corners = (place as? [[NSNumber]])?.filter({ $0.count == 2 }), corners.count > 2 else { throw Failed(why: "place") }
        let points = corners.map { CGPoint(x: $0[0].doubleValue / 100 * Double(s.w), y: $0[1].doubleValue / 100 * Double(s.h)) }
        return refined(outline(points, s.w, s.h), s)
    }

    private static func outline(_ p: [CGPoint], _ w: Int, _ h: Int) -> [Float] {
        var m = [UInt8](repeating: 0, count: w * h)
        if let c = CGContext(data: &m, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0) {
            c.setFillColor(gray: 1, alpha: 1)
            c.addLines(between: p.map { CGPoint(x: $0.x, y: CGFloat(h) - $0.y) })
            c.fillPath()
        }
        return m.map { Float($0) / 255 }
    }

    /// The outline comes from somebody who guessed it by eye: points near its edge go to the side whose colours they have.
    private static func refined(_ m: [Float], _ s: Sheet) -> [Float] {
        let b = bounds(m, s.w, s.h), band = max(4, Int(min(b.width, b.height) * 0.12)), soft = blurred(m, s.w, s.h, band)
        func kinds(_ mine: (Float) -> Bool) -> [[Float]] {
            var all: [[Float]] = []
            for y in stride(from: 0, to: s.h, by: 3) { for x in stride(from: 0, to: s.w, by: 3) where mine(soft[y * s.w + x]) { all.append((0..<3).map { Float(s.c[(y * s.w + x) * 3 + $0]) }) } }
            guard all.count > 12 else { return [] }
            var mid = (0..<6).map { all[$0 * (all.count - 1) / 5] }
            for _ in 0..<6 {
                var sum = [[Float]](repeating: [0, 0, 0, 0], count: 6)
                for p in all { let k = (0..<6).min { far(p, mid[$0]) < far(p, mid[$1]) }!; for c in 0..<3 { sum[k][c] += p[c] }; sum[k][3] += 1 }
                for k in 0..<6 where sum[k][3] > 0 { mid[k] = (0..<3).map { sum[k][$0] / sum[k][3] } }
            }
            return mid
        }
        // The outline is about the main thing of the picture: that one's own edge is the best there is (a black hat before a dark house).
        if let i = s.image, let thing = subject(i, s.w, s.h) {
            var both: Float = 0, any: Float = 0
            for k in 0..<s.w * s.h { both += min(m[k], thing[k]); any += max(m[k], thing[k]) }
            if both > any * 0.7 { return zip(thing, soft).map { $1 < 0.02 ? 0 : min(1, max(0, ($0 - 0.35) / 0.3)) } }
        }
        let inside = kinds { $0 > 0.97 }, outside = kinds { $0 > 0.001 && $0 < 0.12 }
        guard !inside.isEmpty, !outside.isEmpty else { return blurred(m, s.w, s.h, 2) }
        var out = m
        for i in 0..<s.w * s.h where soft[i] > 0.02 && soft[i] < 0.98 {
            let p = (0..<3).map { Float(s.c[i * 3 + $0]) }, a = inside.map { far(p, $0) }.min()!, z = outside.map { far(p, $0) }.min()!
            out[i] = min(1, max(0, 0.5 + (soft[i] - 0.5) * 1.2 + (z - a) / (z + a + 60) * 0.9))
        }
        return blurred(out, s.w, s.h, 2).map { min(1, max(0, ($0 - 0.35) / 0.3)) }
    }

    static func subject(_ i: CGImage, _ w: Int, _ h: Int) -> [Float]? {
        let r = VNGenerateForegroundInstanceMaskRequest(), run = VNImageRequestHandler(cgImage: i)
        try? run.perform([r])
        guard let o = r.results?.first, let m = try? o.generateScaledMaskForImage(forInstances: o.allInstances, from: run) else { return nil }
        CVPixelBufferLockBaseAddress(m, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(m, .readOnly) }
        let mw = CVPixelBufferGetWidth(m), mh = CVPixelBufferGetHeight(m), row = CVPixelBufferGetBytesPerRow(m) / 4
        guard let b = CVPixelBufferGetBaseAddress(m)?.assumingMemoryBound(to: Float.self) else { return nil }
        return (0..<w * h).map { b[min(mh - 1, $0 / w * mh / h) * row + min(mw - 1, $0 % w * mw / w)] }
    }

    private static func frame(_ box: Any?, _ s: Sheet) throws -> CGRect {
        guard let b = box as? [NSNumber], b.count == 4 else { throw Failed(why: "box") }
        let v = b.map { $0.doubleValue / 100 }
        return CGRect(x: v[0] * Double(s.w), y: v[1] * Double(s.h), width: max(0.02, v[2]) * Double(s.w), height: max(0.02, v[3]) * Double(s.h))
    }

    static func bounds(_ m: [Float], _ w: Int, _ h: Int) -> CGRect {
        var x0 = w, x1 = -1, y0 = h, y1 = -1
        for y in 0..<h { for x in 0..<w where m[y * w + x] > 0.3 { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y) } }
        return x1 < x0 ? .zero : CGRect(x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1)
    }

    static func blurred(_ m: [Float], _ w: Int, _ h: Int, _ r: Int) -> [Float] {
        guard r > 0 else { return m }
        var a = m, b = m
        for _ in 0..<2 {
            for y in 0..<h { var sum: Float = 0, n: Float = 0; for x in 0..<min(r, w) { sum += a[y * w + x]; n += 1 }
                for x in 0..<w { if x + r < w { sum += a[y * w + x + r]; n += 1 }; if x - r - 1 >= 0 { sum -= a[y * w + x - r - 1]; n -= 1 }; b[y * w + x] = sum / n } }
            for x in 0..<w { var sum: Float = 0, n: Float = 0; for y in 0..<min(r, h) { sum += b[y * w + x]; n += 1 }
                for y in 0..<h { if y + r < h { sum += b[(y + r) * w + x]; n += 1 }; if y - r - 1 >= 0 { sum -= b[(y - r - 1) * w + x]; n -= 1 }; a[y * w + x] = max(0, sum / n) } }
        }
        return a
    }
    static func grown(_ m: [Float], _ w: Int, _ h: Int, by r: Int) -> [Float] { blurred(m, w, h, r).map { min(1, $0 * 6) } }

    // MARK: Painting on the sheet

    /// `under`: what stands in front of the new thing.
    private static func paint(_ s: inout Sheet, under: [Float]? = nil, _ work: (CGContext) -> Void) {
        let w = s.w, h = s.h, old = s.c
        var px = [UInt8](repeating: 255, count: w * h * 4)
        for i in 0..<w * h { for c in 0..<3 { px[i * 4 + c] = old[i * 3 + c] } }
        guard let c = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return }
        c.interpolationQuality = .high
        work(c)
        for i in 0..<w * h { let k = under?[i] ?? 0; for c in 0..<3 { let v = Float(px[i * 4 + c]); s.c[i * 3 + c] = byte(v + (Float(old[i * 3 + c]) - v) * k) } }
    }
    /// `to` from the top left, turned clockwise by so many degrees.
    private static func turned(_ c: CGContext, _ to: CGRect, _ degrees: Double, _ h: Int, _ draw: (CGContext, CGRect) -> Void) {
        c.translateBy(x: to.midX, y: CGFloat(h) - to.midY)
        c.rotate(by: -degrees * .pi / 180)
        draw(c, CGRect(x: -to.width / 2, y: -to.height / 2, width: to.width, height: to.height))
    }

    private static func bitmap(_ w: Int, _ h: Int, _ px: [UInt8]) -> CGImage? {
        CGDataProvider(data: Data(px) as CFData).flatMap { CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: $0, decode: nil, shouldInterpolate: true, intent: .defaultIntent) }
    }
    private static func cut(_ s: Sheet, _ m: [Float], _ b: CGRect) -> CGImage? {
        let w = Int(b.width), h = Int(b.height)
        guard w > 2, h > 2 else { return nil }
        var px = [UInt8](repeating: 0, count: w * h * 4)
        for y in 0..<h { for x in 0..<w { let i = (y + Int(b.minY)) * s.w + x + Int(b.minX), o = (y * w + x) * 4; for c in 0..<3 { px[o + c] = byte(Float(s.c[i * 3 + c]) * m[i]) }; px[o + 3] = byte(255 * m[i]) } }
        return bitmap(w, h, px)
    }

    /// The thing in a photo without what is round it. `good`: how clearly it stands alone.
    private static func cutOut(_ d: Data) -> (image: CGImage, good: Double)? {
        guard let source = CGImageSourceCreateWithData(d as CFData, nil), let i = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 900] as CFDictionary) else { return nil }
        let w = i.width, h = i.height
        guard let m = subject(i, w, h) else { return nil }
        var px = [UInt8](repeating: 255, count: w * h * 4)
        guard let c = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        c.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h))
        let sheet = Sheet(w: w, h: h, c: (0..<w * h * 3).map { px[$0 / 3 * 4 + $0 % 3] }), b = bounds(m, w, h)
        guard let piece = cut(sheet, m.map { min(1, max(0, ($0 - 0.4) * 2.5)) }, b) else { return nil }
        let edge = [b.minX < 3, b.minY < 3, b.maxX > CGFloat(w) - 3, b.maxY > CGFloat(h) - 3].filter { $0 }.count, part = b.width * b.height / CGFloat(w * h)
        return (piece, 1 - 0.4 * Double(edge) - (part < 0.06 ? 0.5 : 0))
    }

    /// Nearer to the brightness of the place it comes to.
    private static func lit(_ i: CGImage, like s: Sheet, at r: CGRect, by part: Float) -> CGImage {
        let w = i.width, h = i.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        guard let c = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return i }
        c.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h))
        var a: Float = 0, n: Float = 0, b: Float = 0, k: Float = 0
        for o in stride(from: 0, to: px.count, by: 16) where px[o + 3] > 200 { a += light([Float(px[o]), Float(px[o + 1]), Float(px[o + 2])]); n += 1 }
        for y in stride(from: max(0, Int(r.minY)), to: min(s.h, Int(r.maxY)), by: 4) { for x in stride(from: max(0, Int(r.minX)), to: min(s.w, Int(r.maxX)), by: 4) { let o = (y * s.w + x) * 3; b += light([Float(s.c[o]), Float(s.c[o + 1]), Float(s.c[o + 2])]); k += 1 } }
        guard n > 0, k > 0 else { return i }
        let f = 1 + part * (min(1.7, max(0.35, (b / k) / max(20, a / n))) - 1)
        for o in 0..<w * h { for c in 0..<3 { px[o * 4 + c] = min(px[o * 4 + 3], byte(Float(px[o * 4 + c]) * f)) } }
        return bitmap(w, h, px) ?? i
    }

    /// Another colour with the same light and shade.
    /// Only what has the main colour of the place: the tyres, windows and lights of a car stay as they are.
    private static func ofOneColour(_ s: Sheet, _ m: [Float], reach: [Float]) -> [Float] { // `reach`: a little past the outline, which is never exact
        func tint(_ i: Int) -> (Float, Float) {
            let r = Float(s.c[i * 3]), g = Float(s.c[i * 3 + 1]), b = Float(s.c[i * 3 + 2]), l = 0.3 * r + 0.59 * g + 0.11 * b + 14
            return ((r - g) / l, (b - (r + g) / 2) / l)
        }
        let bins = 24, span: Float = 1.6
        func bin(_ t: (Float, Float)) -> Int { let f = { (v: Float) in min(bins - 1, max(0, Int((v / span + 0.5) * Float(bins)))) }; return f(t.1) * bins + f(t.0) }
        var votes = [Float](repeating: 0, count: bins * bins), all: Float = 0
        for i in 0..<s.w * s.h where m[i] > 0.5 { let t = tint(i); votes[bin(t)] += 0.12 + min(1, (t.0 * t.0 + t.1 * t.1).squareRoot()); all += 1 }
        guard all > 0 else { return m }
        var wide = votes
        for y in 0..<bins { for x in 0..<bins { var v: Float = 0; for b in max(0, y - 1)...min(bins - 1, y + 1) { for a in max(0, x - 1)...min(bins - 1, x + 1) { v += votes[b * bins + a] } }; wide[y * bins + x] = v } }
        let best = wide.indices.max { wide[$0] < wide[$1] }!
        var x: Float = 0, y: Float = 0, n: Float = 0
        for i in 0..<s.w * s.h where m[i] > 0.5 { let t = tint(i), b = bin(t); if abs(b % bins - best % bins) <= 1, abs(b / bins - best / bins) <= 1 { x += t.0; y += t.1; n += 1 } }
        x /= max(1, n); y /= max(1, n)
        let strong = (x * x + y * y).squareRoot(), near = max(0.16, strong * 0.5), end = max(0.3, strong * 0.85)
        let out = (0..<s.w * s.h).map { i -> Float in
            guard reach[i] > 0 else { return 0 }
            let t = tint(i), d = ((t.0 - x) * (t.0 - x) + (t.1 - y) * (t.1 - y)).squareRoot()
            return reach[i] * min(1, max(0, (end - d) / (end - near)))
        }
        return blurred(out, s.w, s.h, 1)
    }

    private static func recolour(_ s: inout Sheet, _ place: [Float], _ to: [Float]) {
        let m = ofOneColour(s, place, reach: grown(place, s.w, s.h, by: max(3, s.w / 70)))
        var sum: Float = 0, n: Float = 0
        for i in 0..<s.w * s.h where m[i] > 0.5 { sum += light((0..<3).map { Float(s.c[i * 3 + $0]) }); n += 1 }
        let old = max(18, sum / max(1, n)), new = light(to)
        for i in 0..<s.w * s.h where m[i] > 0 {
            let l = light((0..<3).map { Float(s.c[i * 3 + $0]) }), d = l - old
            for c in 0..<3 {
                let base = to[c] + d * (0.55 + 0.45 * min(1.4, new / old)) * (d < 0 ? max(0.25, to[c] / max(40, to.max()!)) : 1), v = Float(s.c[i * 3 + c])
                s.c[i * 3 + c] = byte(v + (base - v) * m[i])
            }
        }
    }

    // MARK: Faces: the same face, only pulled a little

    private static func face(_ step: Step, _ s: inout Sheet) throws {
        let r = VNDetectFaceLandmarksRequest()
        guard let i = s.image else { throw Failed(why: "no face found") }
        try? VNImageRequestHandler(cgImage: i).perform([r])
        guard let f = r.results?.filter({ $0.landmarks != nil }).max(by: { $0.boundingBox.width < $1.boundingBox.width }), let marks = f.landmarks, let lips = marks.outerLips else { throw Failed(why: "no face found") }
        let size = CGSize(width: s.w, height: s.h), wide = f.boundingBox.width * CGFloat(s.w)
        func at(_ p: VNFaceLandmarkRegion2D?) -> [CGPoint] { (p?.pointsInImage(imageSize: size) ?? []).map { CGPoint(x: $0.x, y: CGFloat(s.h) - $0.y) } }
        var pulls: [(at: CGPoint, by: CGVector, r: CGFloat)] = []
        func pull(_ p: CGPoint, _ x: CGFloat, _ y: CGFloat, _ r: CGFloat) { pulls.append((p, CGVector(dx: x * wide, dy: y * wide), r * wide)) }
        let m = at(lips), mouth = number(step, "mouth"), open = number(step, "open"), brows = number(step, "brows"), tilt = number(step, "frown"), eyes = number(step, "eyes")
        if let l = m.min(by: { $0.x < $1.x }), let q = m.max(by: { $0.x < $1.x }), let low = m.max(by: { $0.y < $1.y }), let top = m.min(by: { $0.y < $1.y }) {
            pull(l, -0.05 * max(0, mouth), -0.075 * mouth, 0.13)
            pull(q, 0.05 * max(0, mouth), -0.075 * mouth, 0.13)
            pull(CGPoint(x: (low.x + top.x) / 2, y: (low.y + top.y) / 2), 0, 0.03 * mouth, 0.12)
            pull(CGPoint(x: l.x - 0.09 * wide, y: l.y - 0.16 * wide), 0, -0.022 * mouth, 0.14) // the cheeks go with it
            pull(CGPoint(x: q.x + 0.09 * wide, y: q.y - 0.16 * wide), 0, -0.022 * mouth, 0.14)
            if open != 0 { pull(low, 0, 0.09 * open, 0.13) }
        }
        let middle = f.boundingBox.midX * CGFloat(s.w)
        for b in [at(marks.leftEyebrow), at(marks.rightEyebrow)] where !b.isEmpty {
            let inner = b.min { abs($0.x - middle) < abs($1.x - middle) }!, outer = b.max { abs($0.x - middle) < abs($1.x - middle) }!
            pull(inner, 0, -0.07 * brows + 0.06 * tilt, 0.1)
            pull(outer, 0, -0.05 * brows - 0.03 * tilt, 0.1)
        }
        for e in [at(marks.leftEye), at(marks.rightEye)] where !e.isEmpty && eyes != 0 {
            let up = e.min { $0.y < $1.y }!, down = e.max { $0.y < $1.y }!, x = (up.x + down.x) / 2
            pull(CGPoint(x: x, y: up.y), 0, -0.03 * eyes, 0.06)
            pull(CGPoint(x: x, y: down.y), 0, 0.02 * eyes, 0.06)
        }
        let old = s, hole = m.count > 4 && open > 0.25 ? m : []
        for y in 0..<s.h { for x in 0..<s.w {
            var dx: CGFloat = 0, dy: CGFloat = 0
            for p in pulls { let u = CGFloat(x) - p.at.x - p.by.dx, v = CGFloat(y) - p.at.y - p.by.dy, d = (u * u + v * v) / (p.r * p.r); if d < 4 { let k = exp(-1.6 * d); dx += p.by.dx * k; dy += p.by.dy * k } }
            if abs(dx) + abs(dy) < 0.05 { continue }
            let fx = min(CGFloat(s.w) - 1.001, max(0, CGFloat(x) - dx)), fy = min(CGFloat(s.h) - 1.001, max(0, CGFloat(y) - dy)), ax = Int(fx), ay = Int(fy), px = Float(fx) - Float(ax), py = Float(fy) - Float(ay)
            for c in 0..<3 {
                func g(_ a: Int, _ b: Int) -> Float { Float(old.c[(min(s.h - 1, b) * s.w + min(s.w - 1, a)) * 3 + c]) }
                s.c[(y * s.w + x) * 3 + c] = byte((g(ax, ay) * (1 - px) + g(ax + 1, ay) * px) * (1 - py) + (g(ax, ay + 1) * (1 - px) + g(ax + 1, ay + 1) * px) * py)
            }
        } }
        guard !hole.isEmpty else { return }
        // An open mouth: dark inside, a row of teeth above.
        let l = hole.min { $0.x < $1.x }!, q = hole.max { $0.x < $1.x }!, mid = CGPoint(x: (l.x + q.x) / 2, y: (l.y + q.y) / 2), half = (q.x - l.x) * 0.36, deep = wide * 0.1 * open
        paint(&s) { c in
            c.translateBy(x: 0, y: CGFloat(old.h)); c.scaleBy(x: 1, y: -1)
            let up = mid.y - wide * 0.05 * max(0, mouth) * 0.4
            let shape = CGMutablePath()
            shape.move(to: CGPoint(x: mid.x - half, y: up)); shape.addQuadCurve(to: CGPoint(x: mid.x + half, y: up), control: CGPoint(x: mid.x, y: up + deep * 0.25)); shape.addQuadCurve(to: CGPoint(x: mid.x - half, y: up), control: CGPoint(x: mid.x, y: up + deep * 2))
            c.addPath(shape); c.clip()
            c.setFillColor(red: 0.22, green: 0.07, blue: 0.07, alpha: 1); c.fill(CGRect(x: 0, y: 0, width: old.w, height: old.h))
            c.setFillColor(red: 0.93, green: 0.9, blue: 0.85, alpha: 1); c.fillEllipse(in: CGRect(x: mid.x - half * 0.95, y: up - deep * 0.3, width: half * 1.9, height: deep * 0.85))
        }
    }

    // MARK: Small things

    private static func number(_ s: Step, _ k: String) -> CGFloat { CGFloat((s[k] as? NSNumber)?.doubleValue ?? 0) }
    private static func byte(_ v: Float) -> UInt8 { UInt8(min(255, max(0, v)) + 0.499) }
    private static func light(_ p: [Float]) -> Float { 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2] }
    private static func far(_ a: [Float], _ b: [Float]) -> Float { let x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return (x * x + y * y + z * z).squareRoot() }
    private static func mean(_ s: Sheet, _ m: [Float]?) -> [Float] {
        var a: [Float] = [0, 0, 0], n: Float = 0
        for i in stride(from: 0, to: s.w * s.h, by: 7) { let k = m?[i] ?? 1; n += k; for c in 0..<3 { a[c] += Float(s.c[i * 3 + c]) * k } }
        return a.map { $0 / max(1, n) }
    }

    /// Where two sheets differ, softly widened; and how much of the picture that is.
    static func differ(_ a: Sheet, _ b: Sheet) -> ([UInt8], Double) {
        var m = [Float](repeating: 0, count: a.w * a.h)
        for i in 0..<m.count { let d = (0..<3).map { abs(Int(a.c[i * 3 + $0]) - Int(b.c[i * 3 + $0])) }.max()!; m[i] = d > 7 ? 1 : 0 }
        let soft = blurred(m, a.w, a.h, 3).map { min(1, $0 * 2.5) }
        return (soft.map { UInt8($0 * 255) }, Double(soft.reduce(0, +)) / Double(m.count))
    }
}
