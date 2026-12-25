// What the command bar says when a task did not finish (src/agent/planner-failure.js, failure.js): what went wrong and
// what to do next, in the interface language. The service sends codes only.
import Foundation

enum PlannerFailureText {
    /// The answer with the sentences before it. `ok`: the run ended with an answer.
    static func wrap(_ answer: String, ok: Bool, failure: [String: Any]?) -> String {
        guard !ok else { return answer }
        // Only a model that is down gets a line of its own; any other answer already says in plain words what is missing.
        guard let reason = failure?["reason"] as? String else { return plain(answer) }
        let said = [failedLine(reason, from: failure?["from"] as? String ?? String(ui: "The model")), nextStep(reason)]
        let raw = answer.hasPrefix("Error: ") ? String(answer.dropFirst(7)) : answer
        let head = said.reduce("") { $0.isEmpty || $0.hasSuffix("。") ? $0 + $1 : "\($0) \($1)" } // no space after "。"
        return raw.isEmpty ? head : "\(head)\n\(String(ui: "Details: \(raw)"))" // one line break: a blank line left a wide gap in the card
    }

    /// The service marks an unfinished task with "Not done:"; the user reads the reason alone, as a sentence.
    static func plain(_ answer: String) -> String {
        let body = answer.replacingOccurrences(of: "^\\s*(?:Error|Not done|未完成)\\s*[:：]\\s*", with: "", options: [.regularExpression, .caseInsensitive])
        guard let first = body.first else { return String(ui: "That did not work. Say it once more?") }
        return first.uppercased() + body.dropFirst()
    }

    /// What went wrong, in one sentence (failure.js reason codes).
    static func failedLine(_ reason: String, from: String) -> String {
        switch reason {
        case "quota": return String(ui: "\(from) is out of quota or balance.")
        case "key": return String(ui: "The key for \(from) is invalid or not allowed.")
        case "model": return String(ui: "The service does not know the model name \(from).")
        case "busy": return String(ui: "\(from) kept saying it is busy (rate limited).")
        case "timeout": return String(ui: "\(from) did not answer in time (timed out).")
        case "local": return String(ui: "The local model server for \(from) is not running.")
        case "network": return String(ui: "\(from) could not be reached (no network connection).")
        default: return String(ui: "\(from) returned an error without saying why.")
        }
    }

    /// What the user can do next.
    static func nextStep(_ reason: String) -> String {
        switch reason {
        case "quota": return String(ui: "Pick another model under Settings › Model.")
        case "key": return String(ui: "Paste a valid key under Settings › Model.")
        case "model": return String(ui: "Check the model name under Settings › Model.")
        case "local": return String(ui: "Start the local model server (such as Ollama or LM Studio), then try again.")
        case "busy": return String(ui: "Wait a minute and try again, or pick another model under Settings › Model.")
        case "timeout": return String(ui: "Check that the service is up and try again, or pick another model under Settings › Model.")
        case "network": return String(ui: "Check the network and the address under Settings › Model, then try again.")
        default: return String(ui: "Try again in a moment, or pick another model under Settings › Model.")
        }
    }
}
