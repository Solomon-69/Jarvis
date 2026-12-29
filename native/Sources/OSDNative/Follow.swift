import CoreGraphics
import Foundation
import OSDNativeSupport

/// The same thing, wherever it is now: `like` remembers how a place looks, `like_next` waits until that look is somewhere else and says where.
/// The hands press a target that jumps away, or one identical box after the other, with no AI between two presses. What is pressed next is
/// decided in Chase (OSDNativeSupport), from the pictures alone.
final class Follow: @unchecked Sendable {
    static let shared = Follow()
    private struct Row { var chase: Chase; let began: Date; var asked: Date? }
    struct Next { let at: CGPoint?; let fresh: Bool, new: Bool, over: Bool }
    private let lock = NSLock()
    private var rows: [pid_t: Row] = [:]
    private static let shrink = 2

    /// `at` in points of the window. Gives back where the thing really is: the point may lie a little beside it.
    func keep(pid: pid_t, window: WindowInfo, at: CGPoint, game: Bool) async throws -> CGPoint {
        let now = try await Self.look(pid: pid, window: window), x = Int(at.x) / Self.shrink, y = Int(at.y) / Self.shrink
        guard x >= 0, y >= 0, x < now.width, y < now.height else { throw NativeError.invalidArgs("that point is outside the window") }
        guard var chase = Chase(now, x: x, y: y, game: game) else { throw NativeError.invalidArgs("there is nothing at that point to know it by: point at the middle of the thing itself") }
        let there = chase.start
        chase.begin(at: 0)
        lock.withLock { rows[pid] = Row(chase: chase, began: Date()) }
        return there == (x, y) ? at : CGPoint(x: there.x * Self.shrink, y: there.y * Self.shrink)
    }

    /// Where the next one is, in points of the window; no place when none came within `waitMs`, or when the game is over.
    func next(pid: pid_t, window: WindowInfo, waitMs: Int, note: LiveView.Note? = nil) async throws -> Next {
        guard var row = lock.withLock({ rows[pid] }) else { throw NativeError.invalidArgs("nothing to follow yet") }
        // A long wait is asked for in parts, so that a stop is heard: it counts from the first one after a press.
        let asked = Date(), first = row.asked ?? asked
        row.asked = first
        defer { let row = row; lock.withLock { rows[pid] = row } }
        while Date().timeIntervalSince(asked) * 1000 < Double(waitMs) {
            try Task.checkCancellation()
            let now = try await Self.look(pid: pid, window: window, note: note) // a look waits for the next change by itself
            switch row.chase.see(now, at: Int(Date().timeIntervalSince(row.began) * 1000), since: Int(Date().timeIntervalSince(first) * 1000)) {
            case .wait: continue
            case .over: return Next(at: nil, fresh: false, new: false, over: true)
            case let .press(x, y, fresh, new): row.asked = nil; return Next(at: CGPoint(x: x * Self.shrink, y: y * Self.shrink), fresh: fresh, new: new, over: false)
            }
        }
        return Next(at: nil, fresh: false, new: false, over: false)
    }

    private static func look(pid: pid_t, window: WindowInfo, note: LiveView.Note? = nil) async throws -> GreyPicture {
        let image = try await LiveView.image(pid: pid, window: window, note: note)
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
        let began = Date(), pid: pid_t, win: WindowInfo, size: CGSize, known = try await knownPlace(req)
        if let known { (pid, win, size) = (known.pid, known.window, known.size) } else { let app = try await requireApp(req); pid = app.pid; (win, size) = try windowAndSize(app, req) }
        guard let t = req["target"] as? [Any], t.count == 2, let x = doubleVal(t[0]), let y = doubleVal(t[1]) else { throw NativeError.invalidArgs("follow needs a point of the last picture") }
        let scale = Double(win.frame.width) / Double(size.width), at = CGPoint(x: x * scale, y: y * scale)
        if !next { let there = try await Follow.shared.keep(pid: pid, window: win, at: at, game: req["game"] as? Bool ?? false); return ["kept": true, "at": [(there.x / scale).rounded(), (there.y / scale).rounded()]] }
        // `timed` (the file time-ops, src/executor/native.js): which way each look took, and its ms.
        let timed = req["timed"] as? Bool == true, looks = Looks(), asked = Date().timeIntervalSince(began) * 1000
        let there = try await Follow.shared.next(pid: pid, window: win, waitMs: min(max(intVal(req["wait_ms"]) ?? 1500, 100), 10_000), note: timed ? looks.add : nil)
        var out: [String: Any] = timed ? ["timing": "\(known == nil ? "full" : "known"), window after \(Int(asked)) ms, looks: \(looks.said), all \(Int(Date().timeIntervalSince(began) * 1000)) ms"] : [:]
        if let at = there.at { out["at"] = [(at.x / scale).rounded(), (at.y / scale).rounded()]; out["fresh"] = there.fresh; if there.new { out["new"] = true } }
        if there.over { out["over"] = true }
        return out
    }
}

/// The looks of one request, for the timing.
private final class Looks: @unchecked Sendable {
    private let lock = NSLock()
    private var all: [String] = []
    func add(_ way: String, _ ms: Double) { lock.withLock { all.append("\(way) \(Int(ms))") } }
    var said: String { lock.withLock { "\(all.count) (\(all.prefix(12).joined(separator: ", ")))" } }
}
