// Streaming speech recognition with a local model the service runs (sherpa-onnx, Settings > Voice >
// Local models): no audio leaves this computer. The app streams 16 kHz mono Float32 samples to
// ws://127.0.0.1:<port>/voice/stream?model=<id>, 100 ms at a time, and sends "Done" at the end. The
// service answers with {text, segment, is_final, is_eof}: the text of the segment in progress as a
// partial, the whole segment when the model hears a pause (is_final), and is_eof after "Done". Same
// contract as AppleASR: each final segment is an utterance.
import AVFoundation
import Foundation
import os

final class LocalASR: StreamingRecognizer, @unchecked Sendable {
    private static let chunkSamples = 1600 // 100 ms at 16 kHz

    private let task: URLSessionWebSocketTask
    private let onPartial: (String) -> Void
    private let onUtterance: (String) -> Void
    private let onFinished: () -> Void
    private let onError: (String) -> Void
    private let queue = DispatchQueue(label: "jarvis.local-asr")
    private let target = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 16000, channels: 1, interleaved: false)!
    private var converter: AVAudioConverter?
    private var pending = [Float]()
    private var finished = false
    private var lastSegment = -1
    /// The segment of the newest text, whether the service called it settled, and the last one the app took before it was final.
    private struct Heard { var segment = 0, settled = false, taken = -1, count = 0, until = Date.distantPast, text = "", given = "", givenIn = -1, others = false, reading = false }
    private let heard = OSAllocatedUnfairLock(initialState: Heard())
    var settled: Bool { heard.withLock { $0.settled } }
    /// Settled while somebody else in the room talks on: how loud it is then says nothing about the user (src/voice/whose.js).
    var othersTalk: Bool { heard.withLock { $0.settled && $0.others } }
    /// The settled words hold everything said up to here: the service may be a little behind the microphone.
    var settledUntil: Date? { heard.withLock { $0.settled ? $0.until : nil } }
    /// The words up to the pause are still being read: on a busy or slow computer that takes longer than the pause.
    var reading: Bool { heard.withLock { $0.reading } }
    private var sent = 0 // samples, on `queue`
    /// What errors are prefixed with: the local model.
    private let label: String

    /// Callbacks arrive on a background queue.
    /// `query`: more parameters for the service (phrases).
    init(model: String, port: Int, label: String = String(ui: "Local voice model"), query: [String: String] = [:],
         onPartial: @escaping (String) -> Void, onUtterance: @escaping (String) -> Void,
         onFinished: @escaping () -> Void, onError: @escaping (String) -> Void) {
        self.label = label
        self.onPartial = onPartial
        self.onUtterance = onUtterance
        self.onFinished = onFinished
        self.onError = onError
        var url = URLComponents(string: "ws://127.0.0.1:\(port)/voice/stream")!
        url.queryItems = [URLQueryItem(name: "model", value: model)]
            + query.sorted { $0.key < $1.key }.filter { !$0.value.isEmpty }.map { URLQueryItem(name: $0.key, value: $0.value) }
        task = URLSession.shared.webSocketTask(with: url.url!)
        task.resume()
        receive()
    }

    func append(_ buffer: AVAudioPCMBuffer) {
        if converter == nil || converter?.inputFormat != buffer.format {
            converter = AVAudioConverter(from: buffer.format, to: target)
        }
        guard let converter else { return }
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * 16000 / buffer.format.sampleRate) + 16
        guard let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: capacity) else { return }
        var fed = false
        converter.convert(to: out, error: nil) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true
            status.pointee = .haveData
            return buffer
        }
        guard out.frameLength > 0, let samples = out.floatChannelData?[0] else { return }
        let chunk = Array(UnsafeBufferPointer(start: samples, count: Int(out.frameLength)))
        queue.async {
            guard !self.finished else { return }
            self.pending += chunk
            while self.pending.count >= Self.chunkSamples {
                self.send(Array(self.pending.prefix(Self.chunkSamples)))
                self.pending.removeFirst(Self.chunkSamples)
            }
        }
    }

    /// The model ends segments at its own pauses.
    func cut() {}

    /// The app acts on the settled words: the service begins a new segment, and nothing more is heard of this one.
    func flushed() {
        let segment = heard.withLock { h -> (Int, Int)? in
            if !h.text.isEmpty { h.given = h.text; h.givenIn = h.segment } // a service that hung: the same words come again when it wakes up
            guard h.settled else { return nil }
            h.settled = false; h.taken = h.segment
            return (h.segment, h.count)
        }
        guard let segment else { return }
        queue.async { if !self.finished { self.task.send(.string(segment.1 > 0 ? "Taken \(segment.0) \(segment.1)" : "Taken \(segment.0)")) { _ in } } }
    }

    /// Sends the rest of the audio and "Done"; the last segment and is_eof follow.
    func finish() {
        queue.async {
            guard !self.finished else { return }
            self.finished = true
            if !self.pending.isEmpty { self.send(self.pending) }
            self.pending = []
            self.task.send(.string("Done")) { _ in }
        }
    }

    func cancel() {
        queue.async { self.finished = true }
        task.cancel(with: .goingAway, reason: nil)
    }

    private func send(_ samples: [Float]) {
        sent += samples.count
        let data = samples.withUnsafeBufferPointer { Data(buffer: $0) } // Float32, little-endian on every Mac
        task.send(.data(data)) { [weak self] error in
            if let error, self?.finished == false { NSLog("Jarvis: local speech \(error.localizedDescription)"); self?.onError(String(ui: "I could not hear that. Try again.")) }
        }
    }

    private func receive() {
        task.receive { [weak self] result in
            guard let self else { return }
            switch result {
            case .failure(let error):
                if !self.finished { NSLog("Jarvis: local speech \(error.localizedDescription)"); self.onError(String(ui: "I could not hear that. Try again.")) }
            case .success(.string(let text)):
                if self.handle(text) { self.receive() }
            case .success:
                self.receive()
            }
        }
    }

    private struct Result: Decodable { var text: String?; var segment: Int?; var is_final: Bool?; var is_eof: Bool?; var is_settled: Bool?; var is_reading: Bool?; var count: Int?; var at: Int?; var others: Bool?; var error: String?; var notice: String?; var model: String? }

    /// Returns false once the stream is over (is_eof or an error).
    private func handle(_ message: String) -> Bool {
        guard let r = try? JSONDecoder().decode(Result.self, from: Data(message.utf8)) else { return true }
        if let error = r.error { onError(HumanWords.reason(localizedLookup(error), or: String(ui: "I could not hear that. Try again."))); return false }
        if r.is_reading == true { heard.withLock { $0.reading = true }; return true }
        if r.is_settled == true || r.is_final == true { heard.withLock { $0.reading = false } }
        let segment = r.segment ?? 0, whole = (r.text ?? "").trimmingCharacters(in: .whitespaces)
        let before = heard.withLock { $0.givenIn == segment ? $0.given : "" }
        let text = SpokenRest.after(before, in: whole)
        let behind = r.at.map { at in queue.sync { max(0, Double(sent - at) / 16000) } } ?? 0
        let late = heard.withLock { h -> Bool in
            // The utterance was over before the service knew the app had taken its first words: what came after them is new.
            if segment == h.taken, r.is_final == true, !text.isEmpty, !before.isEmpty, text != whole { return false }
            guard segment > h.taken else { return true }
            h.segment = segment; h.text = r.is_final == true || whole == SpeechInput.speaking ? "" : whole; h.settled = r.is_settled == true && !text.isEmpty
            h.others = r.others == true
            if h.settled { h.count = r.count ?? 0; h.until = Date().addingTimeInterval(-behind) }
            return false
        }
        if late, r.is_eof != true { return true }
        if r.is_final == true {
            if !text.isEmpty, (r.segment ?? 0) != lastSegment || r.is_eof != true {
                lastSegment = r.segment ?? 0
                onUtterance(text)
            }
            if r.is_eof == true { onFinished(); return false }
            onPartial("")
        } else {
            onPartial(text)
        }
        return true
    }
}
