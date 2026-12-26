// Finds a clap, a snap, a whistle … in what the microphone hears, with the sound classifier built into macOS (Sound Analysis). Nothing is
// kept or sent. A sharp beginning after quiet is looked for first, which costs next to nothing; only then is the moment round it given to
// the classifier: after 0.45 s, where a clear case is decided, and again after 0.85 s. So a room where nothing happens uses no power.
import AVFoundation
import SoundAnalysis

final class SoundWatch: NSObject, SNResultsObserving {
    struct Want: Equatable { let sound: String, ids: [String] }
    /// The sound, how sure the classifier is, and when it began (seconds of audio heard so far).
    typealias Found = (_ sound: String, _ confidence: Double, _ at: Double) -> Void

    static let rate = 16000.0
    private enum Look {
        static let before = 0.15 // what the classifier gets begins a little before the sound
        static let windows = [0.6, 1.0] // the first and the second look
        static let hop = 0.01, louder: Float = 5, least: Float = 0.012, rest = 0.25
        /// How sure it must be at the first and at the second look. Set with 330 recordings (26 Dec 2026): claps, snaps, knocks, clicks, bells, dogs,
        /// babies and coughs against twenty minutes of talk, typing and music.
        static let sure: [String: [Double]] = ["clap": [0.94, 1.0], "snap": [0.72, 0.6], "whistle": [0.7, 0.6], "knock": [0.87, 0.66], "click": [2, 0.7],
                                               "cough": [0.3, 0.4], "doorbell": [0.7, 0.35], "dog": [0.8, 0.8], "baby": [0.15, 0.12]]
        static let usual = [0.7, 0.6]
        /// One clap is a slap, a shot or a hammer to the classifier, each a little: there the signs are added up.
        static let added: Set = ["clap"]
        static let rivals = ["speech", "singing", "music", "typing", "typing_computer_keyboard", "laughter", "cough"]
    }

    private let wants: [Want], found: Found
    private let format = AVAudioFormat(standardFormatWithSampleRate: SoundWatch.rate, channels: 1)!
    private var analyzers = [SNAudioStreamAnalyzer](), fed: [AVAudioFramePosition] = [0, 0], turn = 0
    private var converter: AVAudioConverter?
    private var kept = [Float](), first = 0 // the last second, and the place of its first sample
    private var frame = [Float](), floor: Float = 0.004, quietFor = 1.0, waiting: Int?, looked = 0, last = -10.0
    private var began = 0.0

    init(_ wants: [Want], found: @escaping Found) {
        (self.wants, self.found) = (wants, found)
        super.init()
        for window in Look.windows {
            let analyzer = SNAudioStreamAnalyzer(format: format)
            guard let request = try? SNClassifySoundRequest(classifierIdentifier: .version1) else { return }
            request.windowDuration = CMTime(seconds: window, preferredTimescale: 16000)
            request.overlapFactor = 0
            if (try? analyzer.add(request, withObserver: self)) != nil { analyzers.append(analyzer) }
        }
    }
    var works: Bool { analyzers.count == Look.windows.count }

    /// Everything the microphone hears, on one queue.
    func hear(_ buffer: AVAudioPCMBuffer) {
        guard let samples = resampled(buffer) else { return }
        for s in samples {
            kept.append(s)
            frame.append(s)
            if frame.count == Int(Look.hop * Self.rate) { step() }
        }
        let most = Int(1.6 * Self.rate)
        if kept.count > 2 * most { first += kept.count - most; kept.removeFirst(kept.count - most) }
    }

    private func step() {
        let level = (frame.reduce(0) { $0 + $1 * $1 } / Float(frame.count)).squareRoot(), here = first + kept.count
        frame.removeAll(keepingCapacity: true)
        let loud = level > max(Look.least, floor * Look.louder)
        if loud, quietFor >= 0.06, waiting == nil, Double(here) / Self.rate - last > Look.rest { waiting = here - Int(Look.hop * Self.rate); looked = 0; last = Double(here) / Self.rate }
        quietFor = loud ? 0 : quietFor + Look.hop
        floor = level < floor ? floor + (level - floor) * 0.2 : floor + (level - floor) * 0.004
        guard let at = waiting, here - at >= Int((Look.windows[looked] - Look.before) * Self.rate) else { return }
        turn = looked
        looked += 1
        if looked == Look.windows.count { waiting = nil }
        look(from: at - Int(Look.before * Self.rate))
    }

    private func look(from start: Int) {
        let count = Int(Look.windows[turn] * Self.rate), skip = start - first
        guard works, let clip = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)) else { return }
        clip.frameLength = AVAudioFrameCount(count)
        for i in 0..<count { let k = skip + i; clip.floatChannelData![0][i] = k >= 0 && k < kept.count ? kept[k] : 0 }
        began = Double(start) / Self.rate + Look.before
        analyzers[turn].analyze(clip, atAudioFramePosition: fed[turn])
        fed[turn] += AVAudioFramePosition(count)
    }

    func request(_ request: SNRequest, didProduce result: SNResult) {
        guard let result = result as? SNClassificationResult else { return }
        let all = Dictionary(result.classifications.map { ($0.identifier, $0.confidence) }, uniquingKeysWith: max)
        let of = { (w: Want) in w.ids.compactMap { all[$0] } }
        let scored = wants.map { w in (w.sound, Look.added.contains(w.sound) ? of(w).reduce(0, +) : of(w).max() ?? 0, w.ids) }
        // Of several sounds that are waited for, the one that is over its own mark by most.
        let over = scored.filter { $0.1 >= (Look.sure[$0.0] ?? Look.usual)[turn] }
        guard let best = over.max(by: { $0.1 / (Look.sure[$0.0] ?? Look.usual)[turn] < $1.1 / (Look.sure[$1.0] ?? Look.usual)[turn] }) else { return }
        // Talk, typing or music that is heard more clearly than the sound is what it was.
        let rival = Look.rivals.filter { !best.2.contains($0) }.compactMap { all[$0] }.max() ?? 0
        guard best.1 > rival else { return }
        waiting = nil // decided: no second look
        found(best.0, best.1, began)
    }

    private func resampled(_ buffer: AVAudioPCMBuffer) -> [Float]? {
        if converter?.inputFormat != buffer.format { converter = AVAudioConverter(from: buffer.format, to: format) }
        guard let converter, let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(Double(buffer.frameLength) * Self.rate / buffer.format.sampleRate) + 16) else { return nil }
        var given = false
        converter.convert(to: out, error: nil) { _, status in
            if given { status.pointee = .noDataNow; return nil }
            given = true; status.pointee = .haveData
            return buffer
        }
        return out.floatChannelData.map { Array(UnsafeBufferPointer(start: $0[0], count: Int(out.frameLength))) }
    }
}
