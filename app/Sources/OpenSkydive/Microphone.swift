// The one microphone of the app: the wake word (WakeWord) and voice input (SpeechInput) both listen to it, so the words
// after "Hey Jarvis" are never lost between them. It runs while somebody listens and keeps the last seconds, which a
// new listener can ask for. Nothing is stored or sent. OPENSKYDIVE_MIC_FILE plays a recording instead, for checks.
import AVFoundation

final class Microphone: @unchecked Sendable {
    static let shared = Microphone()
    typealias Sink = (AVAudioPCMBuffer) -> Void
    static let scripted = ProcessInfo.processInfo.environment["OPENSKYDIVE_MIC_FILE"].map { URL(fileURLWithPath: $0) }
    static var available: Bool { scripted != nil || AVCaptureDevice.default(for: .audio) != nil }
    /// How much is kept for a listener that joins late.
    static let kept: TimeInterval = 12

    struct Unavailable: LocalizedError { var errorDescription: String? }

    private let engine = AVAudioEngine()
    private let lock = NSLock()
    private var sinks: [UUID: Sink] = [:]
    private var ring: [(at: Date, buffer: AVAudioPCMBuffer)] = []
    private var running = false
    private var observer: NSObjectProtocol?

    /// Adds a listener (main thread). `since`: first hands it what was heard from that moment on.
    func add(since: Date? = nil, _ sink: @escaping Sink) throws -> UUID {
        let id = UUID()
        lock.withLock {
            if let since { for kept in ring where kept.at >= since { sink(kept.buffer) } }
            sinks[id] = sink
        }
        do { try start() } catch { remove(id); throw error }
        return id
    }

    func remove(_ id: UUID) {
        let empty = lock.withLock { sinks[id] = nil; return sinks.isEmpty }
        if empty { stop() }
    }

    private func start() throws {
        guard !running else { return }
        if let file = Self.scripted {
            running = true
            let began = Date()
            Task { @MainActor in SpeechInput.logMicFile(began) }
            SpeechInput.feed(file: file, tail: 3600) { [weak self] in self?.hear($0) }
            return
        }
        guard AVCaptureDevice.default(for: .audio) != nil else { throw Unavailable(errorDescription: String(ui: "No microphone is available on this Mac")) }
        try tap()
        running = true
        // Headphones came or went: the engine has stopped and its format may be another one.
        observer = observer ?? NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
            guard let self, self.running else { return }
            self.engine.inputNode.removeTap(onBus: 0)
            do { try self.tap() } catch { NSLog("Jarvis: microphone did not come back: \(error)"); self.running = false }
        }
    }

    private func tap() throws {
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0), hardware = input.inputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0, hardware.sampleRate > 0, hardware.channelCount > 0 else {
            throw Unavailable(errorDescription: String(ui: "No microphone is available on this Mac"))
        }
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] tapped, _ in
            self?.hear(InputChannels.loudest(tapped)) // a mic on input 2+ of an interface (#206)
        }
        engine.prepare()
        do { try engine.start() } catch {
            input.removeTap(onBus: 0)
            throw Unavailable(errorDescription: String(ui: "Microphone could not start: \(error.localizedDescription)"))
        }
    }

    private func stop() {
        guard running, Self.scripted == nil else { return }
        running = false
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        lock.withLock { ring.removeAll() }
    }

    private func hear(_ buffer: AVAudioPCMBuffer) {
        guard let own = Self.copy(buffer) else { return } // the tap reuses its buffers
        let now = Date()
        lock.withLock {
            ring.append((now, own))
            while let first = ring.first, now.timeIntervalSince(first.at) > Self.kept { ring.removeFirst() }
            for sink in sinks.values { sink(own) }
        }
    }

    private static func copy(_ b: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        guard let out = AVAudioPCMBuffer(pcmFormat: b.format, frameCapacity: b.frameLength), let from = b.floatChannelData, let to = out.floatChannelData else { return nil }
        out.frameLength = b.frameLength
        let planes = b.format.isInterleaved ? 1 : Int(b.format.channelCount), n = Int(b.frameLength) * (b.format.isInterleaved ? Int(b.format.channelCount) : 1)
        for c in 0..<planes { to[c].update(from: from[c], count: n) }
        return out
    }
}
