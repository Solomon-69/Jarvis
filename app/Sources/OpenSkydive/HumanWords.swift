// Nothing on the screen speaks computer. What a step or a failure is called inside never reaches the user: steps have a few plain names,
// and a reason only a programmer could read becomes a plain sentence.
import Foundation

enum HumanWords {
    private static let technical = #"\bHTTPS?\b(?!://)|\bstatus(?: code)? \d|\b(?:E[A-Z]{5,}|[A-Za-z]*(?:Error|Exception)\b:?)|\berrno\b|\b(?:JSON|MCP|API|URL|stdio|localhost|undefined|null|NaN|stack trace)\b|127\.0\.0\.1|\b0x[0-9a-f]+|\bcode -?\d+|\b[a-z]+_[a-z_]+\b|OSStatus|Domain="#

    static func isTechnical(_ text: String) -> Bool { text.range(of: technical, options: .regularExpression) != nil }

    /// The reason as it is when anyone can read it, else `plain`.
    static func reason(_ text: String, or plain: String = String(ui: "That did not work. Say it once more?")) -> String {
        text.isEmpty || isTechnical(text) ? plain : text
    }

    /// What it is doing, for the corner bar.
    static func step(_ state: String, _ message: String?) -> String {
        guard state == "acting" else { return message == "verifying" ? String(ui: "Checking…") : String(ui: "Thinking…") }
        switch message ?? "" {
        case "open_app", "open_blocked_app": return String(ui: "Opening…")
        case "type_text", "new_note", "textedit", "pages": return String(ui: "Writing…")
        case "files", "read_screen", "look", "see", "notes", "calendar", "find_files": return String(ui: "Looking…")
        default: return String(ui: "Working…")
        }
    }
}
