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
        return said.reduce("") { $0.isEmpty || $0.hasSuffix("。") ? $0 + $1 : "\($0) \($1)" } // no space after "。"
    }

    /// The service marks an unfinished task with "Not done:"; the user reads the reason alone, as a sentence.
    static func plain(_ answer: String) -> String {
        let body = answer.replacingOccurrences(of: "^\\s*(?:Error|Not done|未完成)\\s*[:：]\\s*", with: "", options: [.regularExpression, .caseInsensitive])
        guard !HumanWords.isTechnical(body), let first = body.first else { return String(ui: "That did not work. Say it once more?") }
        return first.uppercased() + body.dropFirst()
    }

    /// What went wrong, in one sentence (failure.js reason codes).
    static func failedLine(_ reason: String, from: String) -> String {
        switch reason {
        case "quota": return String(ui: "\(from) has used up its allowance.")
        case "key": return String(ui: "\(from) did not accept your sign-in.")
        case "model": return String(ui: "\(from) could not be found.")
        case "busy": return String(ui: "\(from) is too busy right now.")
        case "timeout": return String(ui: "\(from) took too long to answer.")
        case "local": return String(ui: "\(from) is not running on this Mac.")
        case "network": return String(ui: "\(from) could not be reached.")
        default: return String(ui: "\(from) had a problem.")
        }
    }

    /// What the user can do next.
    static func nextStep(_ reason: String) -> String {
        switch reason {
        case "quota": return String(ui: "Pick another model under Settings › Model.")
        case "key": return String(ui: "Connect it again under Settings › Model.")
        case "model": return String(ui: "Pick another model under Settings › Model.")
        case "local": return String(ui: "Turn it on under Settings › Model, then try again.")
        case "busy": return String(ui: "Wait a minute and try again, or pick another model under Settings › Model.")
        case "timeout": return String(ui: "Try again in a moment, or pick another model under Settings › Model.")
        case "network": return String(ui: "Check your internet connection, then try again.")
        default: return String(ui: "Try again in a moment, or pick another model under Settings › Model.")
        }
    }
}
