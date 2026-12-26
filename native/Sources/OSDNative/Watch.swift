import CoreGraphics
import Foundation
import OSDNativeSupport

/// Looks at a window without a break and says what happened in it: which spots lit up, in which order, or that a place looks different now.
/// The hands can answer a pattern or a signal at once, with no AI between seeing and pressing.
enum Watch {
    private static let shrink = 4, firstMs = 6000, restMs = 700

    /// `area` in points of the window; the pictures are a quarter of the size, in colour.
    private static func look(pid: pid_t, window: WindowInfo, area: CGRect) async throws -> ColourPicture {
        let image = try await FrameCapture.plain(pid: pid, window: window)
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

    /// The spots that lit up, in points of the window. Waits up to `maxMs`, and ends once all is still again for longer than the pattern's own pauses.
    static func pattern(pid: pid_t, window: WindowInfo, area: CGRect, maxMs: Int) async throws -> (spots: [Flashes.Spot]?, looks: Int, ms: Int) {
        var flashes = Flashes(), looks = 0
        let began = Date()
        func ms() -> Int { Int(Date().timeIntervalSince(began) * 1000) }
        while ms() < maxMs {
            try Task.checkCancellation()
            let picture = try await look(pid: pid, window: window, area: area)
            looks += 1
            flashes.see(picture, at: ms())
            let changed = flashes.count > 1
            if !changed, ms() > min(firstMs, maxMs) { break }
            if changed, ms() - flashes.lastChange > max(restMs, min(flashes.longestPause * 3 / 2, 2500)) { break }
        }
        return (flashes.spots(), looks, ms())
    }

    /// Waits until the place at a point looks different from how it looks now; false when it does not within `maxMs`.
    static func signal(pid: pid_t, window: WindowInfo, at: CGPoint, maxMs: Int) async throws -> (came: Bool, ms: Int) {
        let r = 20.0, area = CGRect(x: at.x - r, y: at.y - r, width: 2 * r, height: 2 * r).intersection(CGRect(origin: .zero, size: window.frame.size)), began = Date()
        guard area.width >= 8, area.height >= 8 else { throw NativeError.invalidArgs("that point is outside the window") }
        func ms() -> Int { Int(Date().timeIntervalSince(began) * 1000) }
        // What was pressed just before may still be changing it: its look counts once it has stayed the same for a moment.
        var was = try await look(pid: pid, window: window, area: area), since = ms()
        while ms() - since < 120, ms() < 900 {
            let now = try await look(pid: pid, window: window, area: area)
            if now.share(from: was) > 0.1 { was = now; since = ms() }
        }
        while ms() < maxMs {
            try Task.checkCancellation()
            if try await look(pid: pid, window: window, area: area).share(from: was) > 0.4 { return (true, ms()) }
        }
        return (false, ms())
    }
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
        let r = try await Watch.pattern(pid: app.pid, window: win, area: area, maxMs: most)
        guard let spots = r.spots else { return ["other": true, "looks": r.looks, "ms": r.ms] }
        return ["looks": r.looks, "ms": r.ms, "spots": spots.map { s in
            [((area.minX + (Double(s.x) + 0.5) * 4) / scale).rounded(), ((area.minY + (Double(s.y) + 0.5) * 4) / scale).rounded(), Double(s.at)]
        }]
    }
}
