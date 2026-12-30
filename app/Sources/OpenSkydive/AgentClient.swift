// Client for the service's built-in agent loop (src/agent/):
//   POST /agent {instruction, context?, thread?} -> {run_id, thread_id}
//   POST /agent/steer {run_id?, text, context?} -> {run_id}   (a finished run continues as a new run)
//   POST /agent/stop {run_id?}                 GET /events (SSE, one JSON object per `data:` line)
//   POST /agent/intent {text, spoken?} -> {instruction, reason, voice_feedback?}   (is a voice take meant for the agent?)
// Decoding is tolerant: unknown fields are ignored and a step's target may arrive as `point: [x, y]`
// or as `x`/`y`. Screen points use a top-left origin on the main display.
import Foundation

enum AgentEvent {
    case status(runID: String?, state: String, message: String?)
    case step(runID: String?, agentID: String?, agent: String?, app: String?, action: String?, label: String?, point: CGPoint?)
    /// What is being done now, in a few words (src/agent/doing.js): "Opening Photos".
    case doing(runID: String?, words: String, app: String?)
    /// The sounds to listen for now, none when it is over (SoundEar).
    case sounds([SoundEar.Rule])
    /// "Close yourself".
    case leave
    /// Claude has the Mac, or no longer has it (src/claude-control.js): the app is orange meanwhile (BrandTheme).
    case control(on: Bool, client: String?)
    case text(runID: String?, delta: String)
    /// `code`: "no_model" when no brain is connected, "no_agent" in MCP-only mode with no decider attached (src/agent/delegate.js noAgent).
    case final(runID: String?, ok: Bool, text: String, code: String? = nil)
    /// An answer to a question asked while a task runs: the task goes on.
    case aside(runID: String?, text: String, beside: Bool)
    /// Spoken feedback: the live-video planner's own voice (src/agent/voiceout.js, AgentClient+Speech.swift).
    case voice(VoiceChunk)
    /// What the planner drew on screen (mark_screen, src/point/mark.js): global points, shown for `seconds`; no strokes
    /// is a numbered ring at `point`, else red pen strokes (a box, an arrow, an underline, freehand).
    case mark(runID: String?, point: CGPoint, label: String?, seconds: Double, strokes: [[CGPoint]])
}

/// `refused`: the service will not start it until the user acts; "permission" is a run while the macOS helper
/// lacks Accessibility or Screen Recording (src/agent/permgate.js), refused before it starts.
enum AgentStart { case started(String)
    case rejected(String), unavailable(String), refused(String) }

struct AgentClient {
    let base: URL

    /// `thread` is "new" for a fresh start; nil keeps the server default ("continue").
    func run(_ instruction: String, context: [String: Any]? = nil, thread: String? = nil) async -> AgentStart {
        var body: [String: Any] = ["instruction": instruction]
        if let context { body["context"] = context }
        if let thread { body["thread"] = thread }
        // Voice feedback on: outside live video the service speaks the run's lines with Gemini TTS (src/agent/tts.js).
        body["speak"] = await MainActor.run { AppSettings.shared.speakReplies }
        if let spoke = await MainActor.run(body: { let s = SpeechInput.lastSound; SpeechInput.lastSound = nil; return s }), Date().timeIntervalSince(spoke) < 20 {
            body["heard_ms"] = Int(Date().timeIntervalSince(spoke) * 1000)
        }
        do {
            let (status, json) = try await post("agent", body)
            if status == 404 { return .unavailable("") }
            if status == 409, let code = json["code"] as? String { return .refused(code) }
            // The service said no to these words: asking again would get the same answer.
            if status == 400 { return .rejected(json["error"] as? String ?? "") }
            guard (200..<300).contains(status) else { return .unavailable("") }
            return .started((json["run_id"] ?? json["id"]) as? String ?? "run")
        } catch {
            return .unavailable("")
        }
    }

    /// Joins a running run's inbox, or continues a finished one as a new run on the same thread.
    /// Something else than the running task waits for it to end, and the answer with it (src/agent/next.js).
    /// Returns the run that now carries the text, or nil when the service does not know the run.
    @discardableResult
    func steer(_ runID: String?, _ text: String, context: [String: Any]? = nil) async -> String? {
        var body: [String: Any] = ["text": text]
        if let runID { body["run_id"] = runID }
        if let context { body["context"] = context }
        guard let (status, json) = try? await post("agent/steer", body, timeout: 3600), (200..<300).contains(status) else { return nil }
        return json["run_id"] as? String
    }

    /// Is a voice take meant for the agent? nil while the service is unreachable (the caller waits and
    /// asks again); a service without the check (an older one) or a refusal counts it as an instruction.
    /// With `rewrite`, `text` is the take cleaned up against `vocabulary` (nil from an older service).
    /// `spoken`: what spoken feedback said lately, so its echo is left out; `commandsOnly`: only the voice-command
    /// check, no model. `feedback`: the take was "别说话了" (false) or "打开语音反馈" (true).
    func intent(_ text: String, rewrite: Bool = false, vocabulary: [String] = [], spoken: [String] = [], commandsOnly: Bool = false, ptt: Bool = false, strict: Bool = false, overVoice: Bool = false,
                timeout: TimeInterval = 10) async -> (instruction: Bool, reason: String, text: String?, feedback: Bool?, room: Bool, goesOn: Bool)? {
        var body: [String: Any] = ["text": text, "rewrite": rewrite, "vocabulary": vocabulary]
        if !spoken.isEmpty { body["spoken"] = spoken }
        if commandsOnly { body["commands_only"] = true }
        if strict { body["strict"] = true } // later in a conversation: only words that ask for something
        if overVoice { body["over_voice"] = true } // the words began while Jarvis itself was speaking
        if ptt { body["ptt"] = true } // push-to-talk: the service skips the rewrite when nothing may be misheard
        guard let (status, json) = try? await post("agent/intent", body, timeout: timeout) else { return nil }
        guard (200..<300).contains(status), let instruction = json["instruction"] as? Bool else { return (true, "HTTP \(status)", nil, nil, false, false) }
        return (instruction, json["reason"] as? String ?? "", json["text"] as? String, json["voice_feedback"] as? Bool, json["room"] as? Bool ?? false, json["goes_on"] as? Bool ?? false) // room: others are talking near the Mac; goes_on: only the beginning of a request
    }

    func stop(_ runID: String?) async {
        _ = try? await post("agent/stop", runID.map { ["run_id": $0] } ?? [:])
    }

    /// "Stop listening": what is small ends, what is important is finished.
    func windDown() async { _ = try? await post("agent/wind-down", [:]) }

    /// Whether these first moments of sound (16 bit, 16 kHz) hold the call "Hey Jarvis".
    func called(_ sound: Data) async -> Bool {
        let own = OwnName.current
        return (try? await post("voice/called", ["pcm": sound.base64EncodedString(), "names": own.map { [$0.name] + $0.alike } ?? [], "greeted": own?.greeted ?? []], timeout: 3))?.1["called"] as? Bool ?? false
    }
    /// What the voice model of the service writes for this sound (NameTraining: how it spells a new name).
    func reads(_ sound: Data) async -> String { (try? await post("voice/called", ["pcm": sound.base64EncodedString(), "read": true], timeout: 20))?.1["text"] as? String ?? "" }

    func post(_ path: String, _ body: [String: Any], timeout: TimeInterval = 10) async throws -> (Int, [String: Any]) {
        var req = URLRequest(url: base.appendingPathComponent(path), timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        return ((resp as? HTTPURLResponse)?.statusCode ?? 0, json)
    }

    /// Follows GET /events for as long as the task lives, reconnecting after errors or a 404.
    func events() -> AsyncStream<AgentEvent> {
        AsyncStream { continuation in
            let task = Task {
                var lastEventID: String?
                while !Task.isCancelled {
                    do {
                        var req = URLRequest(url: base.appendingPathComponent("events"))
                        req.timeoutInterval = 3600
                        req.setValue("text/event-stream", forHTTPHeaderField: "accept")
                        if let lastEventID, !lastEventID.isEmpty { req.setValue(lastEventID, forHTTPHeaderField: "Last-Event-ID") }
                        let (bytes, resp) = try await URLSession.shared.bytes(for: req)
                        if (resp as? HTTPURLResponse)?.statusCode == 200 {
                            for try await line in bytes.lines {
                                if line.hasPrefix("id:") { lastEventID = line.dropFirst(3).trimmingCharacters(in: .whitespaces); continue }
                                guard line.hasPrefix("data:") else { continue }
                                let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                                for e in Self.decodeAll(payload) { continuation.yield(e) }
                            }
                        }
                    } catch {}
                    continuation.yield(.control(on: false, client: nil)) // whoever had the Mac says so again at the next call
                    try? await Task.sleep(nanoseconds: 3_000_000_000)
                }
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    static func decode(_ payload: String) -> AgentEvent? {
        guard let data = payload.data(using: .utf8),
              let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let type = o["type"] as? String else { return nil }
        let run = (o["run_id"] ?? o["run"]) as? String
        switch type {
        case "status":
            return .status(runID: run, state: (o["state"] ?? o["status"]) as? String ?? "", message: o["message"] as? String)
        case "step":
            let agent = (o["agent"] ?? o["client"]) as? String
            let agentID = (o["agent_id"] as? String) ?? agent ?? run
            return .step(runID: run, agentID: agentID, agent: agent, app: o["app"] as? String,
                         action: (o["action"] ?? o["tool"]) as? String,
                         label: (o["label"] ?? o["description"]) as? String, point: PointerPath.target(of: o))
        case "tool", "live":
            return (o["doing"] as? String).map { .doing(runID: run, words: $0, app: o["app"] as? String) }
        case "leave": return .leave
        case "sounds":
            guard let list = o["rules"], let raw = try? JSONSerialization.data(withJSONObject: list) else { return nil }
            return .sounds((try? JSONDecoder().decode([SoundEar.Rule].self, from: raw)) ?? [])
        case "control":
            return (o["on"] as? Bool).map { .control(on: $0, client: o["client"] as? String) }
        case "text", "delta":
            return .text(runID: run, delta: (o["delta"] ?? o["text"]) as? String ?? "")
        case "mark":
            guard let p = PointerPath.target(of: o) else { return nil }
            let strokes = (o["strokes"] as? [[[Double]]] ?? []).map { $0.compactMap { $0.count == 2 ? CGPoint(x: $0[0], y: $0[1]) : nil } }.filter { $0.count >= 2 }
            return .mark(runID: run, point: p, label: o["label"] as? String, seconds: (o["seconds"] as? Double) ?? 6, strokes: strokes)
        case "aside":
            return (o["text"] as? String).map { .aside(runID: run, text: $0, beside: o["beside"] as? Bool == true) }
        case "final", "done", "answer":
            // code "no_model": no brain is connected;
            // "no_agent": MCP-only mode with no decider attached (src/agent/delegate.js noAgent). Shown in UI language.
            // A run refused in a browser left off (issue #65) names it: code "browser_off:<id>" (BrowserControl.names).
            let code = ((o["browser_off"] as? [String: Any])?["id"] as? String).map { "browser_off:\($0)" } ?? o["code"] as? String
            let text = code == "no_model" ? noModelText
                : code == "no_agent"
                ? noModelText
                : (o["text"] ?? o["answer"]) as? String ?? ""
            let ok = o["ok"] as? Bool ?? true
            return AppLanguage.answering(o["lang"] as? String) { finalEvent(o, run: run, code: code, text: text, ok: ok) }
        default:
            return nil
        }
    }

    /// What a run says when nothing can decide it.
    static var noModelText: String { String(ui: "No brain is connected yet. Start Claude or choose a model on this Mac under Settings › Model.") }

    /// The final event; its card sentences are built in the language of the run's words (the event's `lang`).
    private static func finalEvent(_ o: [String: Any], run: String?, code: String?, text: String, ok: Bool) -> AgentEvent {
        // A code's own sentence stays as it is.
        let said = ["no_model", "no_agent"].contains(code ?? "") ? text
            : PlannerFailureText.wrap(text, ok: ok, failure: o["fallback"] as? [String: Any])
        return .final(runID: run, ok: ok, text: said, code: code)
    }

}

extension AgentEvent {
    var runID: String? {
        switch self {
        case .status(let r, _, _), .step(let r, _, _, _, _, _, _), .text(let r, _), .doing(let r, _, _), .final(let r, _, _, _), .aside(let r, _, _), .mark(let r, _, _, _, _): return r
        case .voice(let v): return v.runID
        case .control, .sounds, .leave: return nil
        }
    }
}
