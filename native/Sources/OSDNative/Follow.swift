import CoreGraphics
import Foundation
import OSDNativeSupport

/// The same thing, wherever it is now: `like` remembers how a place looks, `like_next` waits until that look is somewhere else and says where.
/// The hands press a target that jumps away, or one identical box after the other, with no AI between two presses.
final class Follow: @unchecked Sendable {
    static let shared = Follow()
    private struct Kept { let piece: GreyPicture; var stays: [(x: Int, y: Int)] = [] }
    private let lock = NSLock()
    private var kept: [pid_t: Kept] = [:]
    private static let shrink = 2, reach = 11, same = 14, minContrast = 6.0

    /// `at` in points of the window.
    func keep(pid: pid_t, window: WindowInfo, at: CGPoint) async throws {
        let now = try await Self.look(pid: pid, window: window)
        guard let piece = now.piece(around: Int(at.x) / Self.shrink, Int(at.y) / Self.shrink, reach: Self.reach) else { throw NativeError.invalidArgs("that point is outside the window") }
        guard piece.contrast > Self.minContrast else { throw NativeError.invalidArgs("there is nothing at that point to know it by: point at the middle of the thing itself") }
        lock.withLock { kept[pid] = Kept(piece: piece) }
    }

    /// Where it is now, in points of the window; nil when it is nowhere within `waitMs`.
    func next(pid: pid_t, window: WindowInfo, after: CGPoint, waitMs: Int) async throws -> CGPoint? {
        guard var k = lock.withLock({ kept[pid] }) else { throw NativeError.invalidArgs("nothing to follow yet") }
        let old = (x: Int(after.x) / Self.shrink, y: Int(after.y) / Self.shrink), began = Date()
        defer { let k = k; lock.withLock { kept[pid] = k } }
        while Date().timeIntervalSince(began) * 1000 < Double(waitMs) {
            try Task.checkCancellation()
            let now = try await Self.look(pid: pid, window: window)
            k.stays.removeAll { now.difference(k.piece, atX: $0.x, $0.y) ?? .max > Self.same }
            let still = (now.difference(k.piece, atX: old.x, old.y) ?? .max) <= Self.same
            // It has not gone yet: what was pressed needs a moment. After that it is a thing that stays, and counts as done.
            if still, Date().timeIntervalSince(began) < 0.25 { try await Task.sleep(nanoseconds: 8_000_000); continue }
            if still { k.stays.append(old) }
            if let hit = now.find(k.piece, not: k.stays, limit: Self.same) { return CGPoint(x: hit.x * Self.shrink, y: hit.y * Self.shrink) }
            try await Task.sleep(nanoseconds: 15_000_000)
        }
        return nil
    }

    private static func look(pid: pid_t, window: WindowInfo) async throws -> GreyPicture {
        let image = try await FrameCapture.plain(pid: pid, window: window)
        let w = max(1, Int(window.frame.width) / shrink), h = max(1, Int(window.frame.height) / shrink)
        var out = [UInt8](repeating: 0, count: w * h)
        out.withUnsafeMutableBytes { p in
            guard let c = CGContext(data: p.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return }
            c.interpolationQuality = .low
            c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        }
        return GreyPicture(width: w, height: h, pixels: out)
    }
}

extension Router {
    func likeOp(_ req: [String: Any], next: Bool) async throws -> [String: Any] {
        guard ScreenAccess.granted else { throw NativeError.permission("screen-recording") }
        let app = try await requireApp(req), (win, size) = try windowAndSize(app, req)
        guard let t = req["target"] as? [Any], t.count == 2, let x = doubleVal(t[0]), let y = doubleVal(t[1]) else { throw NativeError.invalidArgs("follow needs a point of the last picture") }
        let scale = Double(win.frame.width) / Double(size.width), at = CGPoint(x: x * scale, y: y * scale)
        if !next { try await Follow.shared.keep(pid: app.pid, window: win, at: at); return ["kept": true] }
        guard let there = try await Follow.shared.next(pid: app.pid, window: win, after: at, waitMs: min(max(intVal(req["wait_ms"]) ?? 1500, 100), 10_000)) else { return [:] }
        return ["at": [(there.x / scale).rounded(), (there.y / scale).rounded()]]
    }
}
