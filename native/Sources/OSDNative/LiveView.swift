import CoreMedia
import Foundation
import OSDNativeSupport
import ScreenCaptureKit
import VideoToolbox

/// One window as a running picture, for the steps that see and press by themselves (Follow, Watch). A single picture costs 60 to 100 ms;
/// here the last one is ready at once, and a look waits only for the next change. Stays on this Mac, opens at the first look, closes itself after `idle`.
final class LiveView: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
    private static let gate = NSLock()
    nonisolated(unsafe) private static var open: [CGWindowID: LiveView] = [:]
    nonisolated(unsafe) private static var refused: [CGWindowID: Date] = [:]
    private static let idle = 3.0, turnMs = 17.0, firstMs = 700.0, againAfter = 30.0
    private static let queue = DispatchQueue(label: "live-view", qos: .userInteractive)

    private let lock = NSLock(), id: CGWindowID, size: CGSize
    private var stream: SCStream?, buffer: CVPixelBuffer?
    private var came = 0, given = 0, used = Date(), over = false

    private init(id: CGWindowID, size: CGSize) { self.id = id; self.size = size }

    /// How the window looks now, one pixel for each point. Waits a moment for something newer than the caller had last; a single picture where no stream comes.
    static func image(pid: pid_t, window: WindowInfo, note: Note? = nil) async throws -> CGImage {
        let began = Date(), before = gate.withLock { open[window.id] }
        var way = "refused, single"
        defer { note?(way, Date().timeIntervalSince(began) * 1000) }
        if let live = await view(pid: pid, window: window) {
            way = live === before ? "kept" : "new"
            if let image = await live.latest() { return image }
            way += " without a picture, single"
            live.close(refuse: true)
        }
        return try await FrameCapture.plain(pid: pid, window: window)
    }

    /// Told of a look: which way it took (kept stream, new stream, refused, single picture) and its ms.
    typealias Note = (String, Double) -> Void

    private static func view(pid: pid_t, window: WindowInfo) async -> LiveView? {
        let (now, no) = gate.withLock { (open[window.id], refused[window.id].map { Date().timeIntervalSince($0) < againAfter } ?? false) }
        if let now, now.size == window.frame.size, !now.lock.withLock({ now.over }) { return now }
        now?.close()
        guard !no, window.frame.width > 0, window.frame.height > 0 else { return nil }
        let live = LiveView(id: window.id, size: window.frame.size)
        do { try await WindowCache.shared.with(pid: pid, window: window) { try await live.start($0) } } catch { live.close(refuse: true); return nil }
        gate.withLock { open[window.id] = live }
        Task.detached { // forgotten by whoever looked: it does not run on
            while live.lock.withLock({ !live.over && Date().timeIntervalSince(live.used) < idle }) { try? await Task.sleep(nanoseconds: 500_000_000) }
            live.close()
        }
        return live
    }

    private func start(_ window: SCWindow) async throws {
        let c = SCStreamConfiguration()
        c.width = max(1, Int(size.width.rounded())); c.height = max(1, Int(size.height.rounded()))
        c.minimumFrameInterval = CMTime(value: 1, timescale: 60)
        c.pixelFormat = kCVPixelFormatType_32BGRA
        c.queueDepth = 5
        c.showsCursor = false; c.capturesAudio = false; c.ignoreShadowsSingleWindow = true
        let s = SCStream(filter: SCContentFilter(desktopIndependentWindow: window), configuration: c, delegate: self)
        try s.addStreamOutput(self, type: .screen, sampleHandlerQueue: Self.queue)
        lock.withLock { stream = s }
        try await s.startCapture()
    }

    private func latest() async -> CGImage? {
        let began = Date()
        while !Task.isCancelled {
            let (has, new, dead) = lock.withLock { () -> (Bool, Bool, Bool) in used = Date(); return (came > 0, came > given, over) }
            if dead { return nil }
            if new || Date().timeIntervalSince(began) * 1000 > (has ? Self.turnMs : Self.firstMs) { break }
            try? await Task.sleep(nanoseconds: 2_000_000)
        }
        guard let b = lock.withLock({ given = came; return buffer }) else { return nil }
        var image: CGImage?
        return VTCreateCGImageFromCVPixelBuffer(b, options: nil, imageOut: &image) == noErr ? image : nil
    }

    private func close(refuse: Bool = false) {
        let s = lock.withLock { () -> SCStream? in defer { stream = nil; buffer = nil; over = true }; return stream }
        Self.gate.withLock {
            if Self.open[id] === self { Self.open[id] = nil }
            if refuse { Self.refused[id] = Date() }
        }
        if let s { Task.detached { try? await s.stopCapture() } }
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen, let b = sample.imageBuffer else { return } // a turn without a change brings no picture
        lock.withLock { guard !over else { return }; buffer = b; came += 1 }
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) { close() }
}
