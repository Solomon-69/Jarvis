// Spoken feedback events from GET /events (src/agent/voiceout.js): a live-video planner's own voice, sent live and
// never replayed. Each carries the run and the planner's generation, and one of: a chunk of audio (base64 PCM16 LE
// mono at `rate`), the words that audio says (for the echo filter), or `flush` (the generation was interrupted).
import Foundation

extension AgentClient {
    static func decodeAll(_ payload: String) -> [AgentEvent] {
        guard let event = decode(payload) ?? decodeVoice(payload) else { return [] }
        // A step says what it does as well: the words come first.
        guard case .step(let run, _, _, let app, _, _, _) = event, let o = (try? JSONSerialization.jsonObject(with: Data(payload.utf8))) as? [String: Any], let words = o["doing"] as? String else { return [event] }
        return [.doing(runID: run, words: words, app: app), event]
    }

    private static func decodeVoice(_ payload: String) -> AgentEvent? {
        guard let data = payload.data(using: .utf8),
              let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              o["type"] as? String == "voice" else { return nil }
        let audio = (o["audio"] as? String).flatMap { Data(base64Encoded: $0) }
        return .voice(VoiceChunk(runID: o["run_id"] as? String, gen: o["gen"] as? Int ?? 0, audio: audio,
                                 rate: o["rate"] as? Double ?? 24000, text: o["text"] as? String, flush: o["flush"] as? String,
                                 error: o["error"] as? String))
    }
}

/// One `voice` event: audio to play, the words it says, or a flush of its generation.
struct VoiceChunk {
    let runID: String?
    let gen: Int
    let audio: Data?
    let rate: Double
    let text: String?
    let flush: String?
    /// The run stays silent (src/agent/tts.js): the Mac could not make the voice.
    let error: String?
    /// The generation it belongs to, as SpeechOutput keys it.
    var key: String { "\(runID ?? "-")#\(gen)" }
}
