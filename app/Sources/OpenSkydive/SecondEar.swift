// The first moments of what somebody says, also read by the voice model in the service on this Mac (src/voice/called.js). The Mac's dictation, which
// waits for the name, missed three of nine calls said very fast (27 Dec 2026). Used by WakeEar, under its lock.
import AVFoundation

final class SecondEar {
    /// This much is enough for "Hey Jarvis" and a word or two. Some calls are only understood with the rest of the sentence, so a short one is read whole too.
    private static let first = 1.7, longest = 4.5, rate = 16000.0
    private let target = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: SecondEar.rate, channels: 1, interleaved: false)!
    private var converter: AVAudioConverter?
    private var sound: [Int16] = []
    private var open = false, looked = false

    /// Somebody begins to make a sound; `before` is what came just ahead of it.
    func begin(_ before: [AVAudioPCMBuffer]) {
        sound.removeAll(keepingCapacity: true)
        open = true
        looked = false
        for b in before { add(b) }
    }

    /// The first moments, once they are whole.
    func hear(_ buffer: AVAudioPCMBuffer) -> Data? {
        guard open else { return nil }
        add(buffer)
        if Double(sound.count) > Self.longest * Self.rate { open = false }
        guard !looked, Double(sound.count) >= Self.first * Self.rate else { return nil }
        looked = true
        return whole
    }

    /// It is quiet again: a short call ("Jarvis?") is whole now.
    func end() -> Data? {
        defer { open = false }
        return open && Double(sound.count) > 0.5 * Self.rate ? whole : nil
    }

    /// All that was given with `begin` (NameTraining).
    var everything: Data { whole }

    private var whole: Data { sound.withUnsafeBufferPointer { Data(buffer: $0) } }

    private func add(_ buffer: AVAudioPCMBuffer) {
        if converter == nil || converter?.inputFormat != buffer.format { converter = AVAudioConverter(from: buffer.format, to: target) }
        let room = AVAudioFrameCount(Double(buffer.frameLength) * Self.rate / buffer.format.sampleRate) + 16
        guard let converter, let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: room) else { return }
        var fed = false
        converter.convert(to: out, error: nil) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true
            status.pointee = .haveData
            return buffer
        }
        guard out.frameLength > 0, let samples = out.floatChannelData?[0] else { return }
        sound += UnsafeBufferPointer(start: samples, count: Int(out.frameLength)).map { Int16(max(-1, min(1, $0)) * 32767) }
    }
}
