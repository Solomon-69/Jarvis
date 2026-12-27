// The one microphone of the app: the wake word (WakeWord) and voice input (SpeechInput) both listen to it, so the words
// after "Hey Jarvis" are never lost between them. It runs while somebody listens and keeps the last seconds, which a
// new listener can ask for. Nothing is stored or sent. OPENSKYDIVE_MIC_FILE plays a recording instead, for checks.
import AVFoundation
import CoreAudio

final class Microphone: @unchecked Sendable {
    static let shared = Microphone()
    typealias Sink = (AVAudioPCMBuffer) -> Void
    static let scripted = ProcessInfo.processInfo.environment["OPENSKYDIVE_MIC_FILE"].map { URL(fileURLWithPath: $0) }
    static var available: Bool { scripted != nil || FedSound.on || (!shut && AVCaptureDevice.default(for: .audio) != nil) }
    /// Shut by whoever trains Jarvis on this Mac (`defaults write com.solomon.macpilot microphoneShut -bool true`): nothing opens it then, whatever is set,
    /// also when a test breaks off or the app starts again. Only a test's own sound (FedSound) and typed words come in. Nobody else has this key.
    static var shut: Bool { UserDefaults.standard.bool(forKey: "microphoneShut") }
    /// How much is kept for a listener that joins late.
    static let kept: TimeInterval = 12

    struct Unavailable: LocalizedError { var errorDescription: String? }

    /// A new one at each start: an engine keeps the device it was made with, and may never come back after sleep.
    private var engine = AVAudioEngine()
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
        if FedSound.on { // a test: the microphone stays shut
            running = true
            FedSound.run(into: { [weak self] in self?.hear($0) }, over: { [weak self] in
                ListeningLog.note("the test is over, the microphone listens again")
                self?.running = false
                self?.restart()
            })
            return
        }
        guard !Self.shut, AVCaptureDevice.default(for: .audio) != nil else { throw Unavailable(errorDescription: String(ui: "No microphone is available on this Mac")) }
        engine = AVAudioEngine()
        try tap()
        running = true
        // Headphones came or went: the engine has stopped and its format may be another one.
        observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
            self?.restart()
        }
    }

    /// Starts the sound again for the same listeners (main thread). When that fails they hear nothing, and WakeWord tries again.
    func restart() {
        guard Self.scripted == nil, !FedSound.on, !lock.withLock({ sinks.isEmpty }) else { return }
        halt()
        do { try start() } catch { ListeningLog.note("the microphone did not come back: \(error.localizedDescription)") }
    }

    /// Calls back on the main thread when the Mac's chosen microphone becomes another one.
    static func onDefaultChange(_ changed: @escaping @MainActor () -> Void) {
        var a = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultInputDevice, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &a, .main) { _, _ in MainActor.assumeIsolated { changed() } }
    }

    private func tap() throws {
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0), hardware = input.inputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0, hardware.sampleRate > 0, hardware.channelCount > 0 else {
            throw Unavailable(errorDescription: String(ui: "No microphone is available on this Mac"))
        }
        // nil: the format the input has now. A given one that no longer fits ends the app.
        input.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] tapped, _ in
            self?.hear(InputChannels.loudest(tapped)) // a mic on input 2+ of an interface (#206)
        }
        engine.prepare()
        do { try engine.start() } catch {
            input.removeTap(onBus: 0)
            throw Unavailable(errorDescription: String(ui: "Microphone could not start: \(error.localizedDescription)"))
        }
    }

    private func stop() {
        guard running, Self.scripted == nil, !FedSound.on else { return }
        halt()
        lock.withLock { ring.removeAll() }
    }

    private func halt() {
        if let observer { NotificationCenter.default.removeObserver(observer) }
        observer = nil
        guard running else { return }
        running = false
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
    }

    private func hear(_ buffer: AVAudioPCMBuffer) {
        guard let own = Self.copy(buffer) else { return } // the tap reuses its buffers
        let now = Date()
        lock.withLock {
            ring.append((now, own))
            while let first = ring.first, now.timeIntervalSince(first.at) > Self.kept { ring.removeFirst() }
            for sink in sinks.values { sink(own) }
            CheckLog.keep(own)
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
