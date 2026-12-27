import CoreGraphics
import Foundation
import OSDNativeSupport
import Vision

/// Looks at a window without a break and says what happened in it: which spots lit up, in which order, or that a place looks different now.
/// The hands can answer a pattern or a signal at once, with no AI between seeing and pressing.
enum Watch {
    private static let shrink = 4
    static let firstMs = 6000
    /// A stop from outside: every look that is under way in that app ends at its next picture.
    private static let lock = NSLock()
    nonisolated(unsafe) private static var stops: [pid_t: Int] = [:]
    static func stop(_ pid: pid_t) { lock.withLock { stops[pid, default: 0] += 1 } }
    static func stopped(_ pid: pid_t) -> Int { lock.withLock { stops[pid] ?? 0 } }

    /// `area` in points of the window; the pictures are a quarter of the size, in colour.
    static func look(pid: pid_t, window: WindowInfo, area: CGRect) async throws -> ColourPicture {
        let image = try await LiveView.image(pid: pid, window: window)
        let k = Double(image.width) / max(1, window.frame.width), cut = image.cropping(to: area.applying(CGAffineTransform(scaleX: k, y: k))) ?? image
        let w = max(1, Int(area.width) / shrink), h = max(1, Int(area.height) / shrink)
        var out = [UInt8](repeating: 0, count: w * h * 4)
        out.withUnsafeMutableBytes { p in
            guard let c = CGContext(data: p.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return }
            c.interpolationQuality = .low
            c.draw(cut, in: CGRect(x: 0, y: 0, width: w, height: h))
        }
        return ColourPicture(width: w, height: h, pixels: out)
    }

    /// `firstMs`: so long it waits for a first light.
    /// The spots that lit up, in points of the window. Waits up to `maxMs`, and ends once all is still again for longer than the pattern's own pauses.
    static func pattern(pid: pid_t, window: WindowInfo, area: CGRect, after: Bool, own: [CGPoint], maxMs: Int, firstMs: Int = Watch.firstMs) async throws -> (spots: [Flashes.Spot]?, looks: Int, ms: Int) {
        var flashes = Flashes(own: own.map { (Int($0.x - area.minX) / shrink, Int($0.y - area.minY) / shrink) }), looks = 0, rest = 1500
        let began = Date(), stops = stopped(pid)
        func ms() -> Int { Int(Date().timeIntervalSince(began) * 1000) }
        while ms() < maxMs, stopped(pid) == stops {
            let picture = try await look(pid: pid, window: window, area: area)
            looks += 1
            if flashes.see(picture, at: ms()) { rest = 0 }
            let still = ms() - flashes.lastChange
            if flashes.count < 2 { if still > min(firstMs, maxMs) { break }; continue }
            if rest == 0, still > 600 { rest = flashes.patience(fresh: after) } // asked once in every pause
            guard rest > 0, still > rest else { continue }
            if flashes.spots(fresh: after)?.isEmpty == false || still > min(firstMs, maxMs) { break }
        }
        return (flashes.spots(fresh: after), looks, ms())
    }

    /// Waits until the place at a point looks different from how it looks now; false when it does not within `maxMs`.
    static func signal(pid: pid_t, window: WindowInfo, at: CGPoint, maxMs: Int) async throws -> (came: Bool, ms: Int) {
        let r = 20.0, area = CGRect(x: at.x - r, y: at.y - r, width: 2 * r, height: 2 * r).intersection(CGRect(origin: .zero, size: window.frame.size)), began = Date(), stops = stopped(pid)
        guard area.width >= 8, area.height >= 8 else { throw NativeError.invalidArgs("that point is outside the window") }
        func ms() -> Int { Int(Date().timeIntervalSince(began) * 1000) }
        // What was pressed just before may still be changing it: its look counts once it has stayed the same for a moment.
        var was = try await look(pid: pid, window: window, area: area), since = ms()
        while ms() - since < 120, ms() < 900 {
            let now = try await look(pid: pid, window: window, area: area)
            if now.share(from: was) > 0.1 { was = now; since = ms() }
        }
        while ms() < maxMs, stopped(pid) == stops {
            if try await look(pid: pid, window: window, area: area).share(from: was) > 0.4 { return (true, ms()) }
        }
        return (false, ms())
    }
}

/// What stands in one place of a window, one thing after the other: read, and read again as soon as something else is there.
final class Shown: @unchecked Sendable {
    static let shared = Shown()
    private let lock = NSLock()
    private var last: [pid_t: ColourPicture] = [:]

    /// The words there; with `next`, once the place looks different from the last reading, or after `maxMs`.
    func text(pid: pid_t, window: WindowInfo, area: CGRect, next: Bool, maxMs: Int) async throws -> (text: String, changed: Bool, ms: Int) {
        let began = Date(), old = next ? lock.withLock { last[pid] } : nil
        func ms() -> Int { Int(Date().timeIntervalSince(began) * 1000) }
        var now = try await Watch.look(pid: pid, window: window, area: area), changed = old == nil
        let stops = Watch.stopped(pid)
        while let old, !changed, ms() < maxMs, Watch.stopped(pid) == stops {
            now = try await Watch.look(pid: pid, window: window, area: area)
            changed = now.share(from: old) > 0.002
        }
        while ms() < maxMs + 300 { // it fades or slides in: read once it stands still
            let again = try await Watch.look(pid: pid, window: window, area: area)
            if again.share(from: now) < 0.001 { break }
            now = again
        }
        lock.withLock { last[pid] = now }
        let image = try await LiveView.image(pid: pid, window: window), k = Double(image.width) / max(1, window.frame.width)
        guard let cut = image.cropping(to: area.applying(CGAffineTransform(scaleX: k, y: k))) else { throw NativeError.invalidArgs("that area is outside the window") }
        let words = try TextRecognizer.recognize(cut, languages: Self.languages, correct: false).compactMap { $0["text"] as? String }
        return (words.joined(separator: "\n"), changed, ms())
    }
    /// The Mac's own languages first, as far as they can be read; English always.
    private static let languages: [String] = {
        let can = (try? VNRecognizeTextRequest().supportedRecognitionLanguages()) ?? ["en-US"]
        let own = Locale.preferredLanguages.compactMap { l in can.first { $0 == l || $0.hasPrefix(String(l.prefix(2))) } }
        return own.contains { $0.hasPrefix("en") } ? own : own + ["en-US"]
    }()
}

extension Router {
    func watchOp(_ req: [String: Any]) async throws -> [String: Any] {
        guard ScreenAccess.granted else { throw NativeError.permission("screen-recording") }
        let app = try await requireApp(req), (win, size) = try windowAndSize(app, req)
        let scale = Double(win.frame.width) / Double(size.width), most = min(max(intVal(req["wait_ms"]) ?? 15_000, 200), 60_000)
        if let t = req["target"] as? [Any], t.count == 2, let x = doubleVal(t[0]), let y = doubleVal(t[1]) {
            let r = try await Watch.signal(pid: app.pid, window: win, at: CGPoint(x: x * scale, y: y * scale), maxMs: most)
            return ["came": r.came, "ms": r.ms]
        }
        let all = CGRect(origin: .zero, size: win.frame.size)
        var area = all
        if let a = (req["area"] as? [Any])?.compactMap(doubleVal), a.count == 4 { area = CGRect(x: a[0] * scale, y: a[1] * scale, width: a[2] * scale, height: a[3] * scale).intersection(all) }
        guard area.width >= 40, area.height >= 40 else { throw NativeError.invalidArgs("watch needs an area of the last picture: [x, y, width, height]") }
        if let read = req["read"] as? String {
            let r = try await Shown.shared.text(pid: app.pid, window: win, area: area, next: read == "next", maxMs: most)
            return ["text": r.text, "changed": r.changed, "ms": r.ms]
        }
        let own = (req["own"] as? [[Any]] ?? []).compactMap { p in p.count == 2 ? doubleVal(p[0]).flatMap { x in doubleVal(p[1]).map { CGPoint(x: x * scale, y: $0 * scale) } } : nil }
        let first = intVal(req["first_ms"]) ?? Watch.firstMs
        let r = try await Watch.pattern(pid: app.pid, window: win, area: area, after: req["after"] as? Bool ?? false, own: own, maxMs: most, firstMs: first)
        guard let spots = r.spots else { return ["other": true, "looks": r.looks, "ms": r.ms] }
        return ["looks": r.looks, "ms": r.ms, "spots": spots.map { s in
            [((area.minX + (Double(s.x) + 0.5) * 4) / scale).rounded(), ((area.minY + (Double(s.y) + 0.5) * 4) / scale).rounded(), Double(s.at)]
        }]
    }
}
