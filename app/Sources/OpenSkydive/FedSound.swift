// For tests only: the sound comes from a folder, and the microphone is never opened. The tester puts a sentence there as a file, and it goes the way of
// every sound: the name, the end of a sentence, interruptions, the recognition. So nobody in the room can get into a test, and nothing is heard of one:
// Jarvis's own voice runs without sound for the same time (SpeechOutput). OPENSKYDIVE_SOUND_FOLDER switches it on for one start of the app; a normal start
// knows nothing of it. The tester renews the file "alive" every two seconds. When it stops, for whatever reason, the microphone and the voice come back.
import AVFoundation

enum FedSound {
    nonisolated(unsafe) private(set) static var folder = ProcessInfo.processInfo.environment["OPENSKYDIVE_SOUND_FOLDER"].map { URL(fileURLWithPath: $0, isDirectory: true) }
    static var on: Bool { folder != nil }
    /// Only for a film with sound: Jarvis's own voice is heard. The microphone stays shut, so it can't hear itself.
    static let aloud = ProcessInfo.processInfo.environment["OPENSKYDIVE_SOUND_ALOUD"] == "1"
    private static let rate = 48_000.0, step = 0.1, alone: TimeInterval = 20
    /// As quiet as a quiet room, but not nothing: a microphone never gives plain zeros.
    private static let room: Float = 0.0004

    /// Gives sound in real time until the tester is gone; `over` is called then, on the main thread.
    static func run(into hear: @escaping (AVAudioPCMBuffer) -> Void, over: @escaping @Sendable () -> Void) {
        guard let folder, let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1) else { return }
        Thread.detachNewThread {
            let began = Date(), frames = Int(rate * step)
            var sentence = [Float](), at = 0, name = ""
            for n in 1... {
                if gone(folder, "cut") { sentence = []; at = 0 }
                if at >= sentence.count {
                    if !name.isEmpty { CheckLog.note("fed ends \(name)"); name = "" }
                    if let next = next(in: folder) { (sentence, at, name) = (next.samples, 0, next.name); CheckLog.note("fed begins \(name)") }
                }
                guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames)), let out = buffer.floatChannelData?[0] else { return }
                buffer.frameLength = AVAudioFrameCount(frames)
                for i in 0..<frames { out[i] = Float.random(in: -room...room) + (at + i < sentence.count ? sentence[at + i] : 0) }
                at += frames
                hear(buffer)
                if n % 50 == 0, age(folder) > alone { break }
                Thread.sleep(until: began.addingTimeInterval(Double(n) * step))
            }
            self.folder = nil
            CheckLog.note("fed over")
            DispatchQueue.main.async(execute: over)
        }
    }

    private static func age(_ folder: URL) -> TimeInterval {
        let at = try? FileManager.default.attributesOfItem(atPath: folder.appendingPathComponent("alive").path)[.modificationDate] as? Date
        return Date().timeIntervalSince(at ?? .distantPast)
    }

    private static func gone(_ folder: URL, _ file: String) -> Bool { (try? FileManager.default.removeItem(at: folder.appendingPathComponent(file))) != nil }

    /// The next sentence, in the order of the names: 48,000 values a second, one channel. The file is taken away.
    private static func next(in folder: URL) -> (name: String, samples: [Float])? {
        let all = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        guard let url = all.filter({ $0.pathExtension == "wav" }).min(by: { $0.lastPathComponent < $1.lastPathComponent }) else { return nil }
        defer { try? FileManager.default.removeItem(at: url) }
        guard let file = try? AVAudioFile(forReading: url), file.processingFormat.sampleRate == rate, let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)),
              (try? file.read(into: buffer)) != nil, let data = buffer.floatChannelData?[0] else { CheckLog.note("fed not read \(url.lastPathComponent)"); return nil }
        return (url.deletingPathExtension().lastPathComponent, Array(UnsafeBufferPointer(start: data, count: Int(buffer.frameLength))))
    }
}
