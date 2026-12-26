import Foundation

/// The app a question of macOS names, as the box writes it: "“Notes” would like to …", "Allow “Jarvis” to add events to your calendar?",
/// "Autoriser « Jarvis » à …". Spanish leaves the name bare ("¿Permitir que Jarvis acceda …"), so there only `own` can be told apart.
enum AskerName {
    static func find(_ text: String, own: String) -> String {
        let quoted = #"^(?:(?:allow|autoriser|accorder à)\s+)?["“«„]\s*([^"”»]+?)\s*["”»]"#
        if let name = first(quoted, text) { return name }
        return first(#"^¿permitir (?:que|a) ("# + NSRegularExpression.escapedPattern(for: own) + #")\s"#, text) ?? ""
    }

    private static func first(_ pattern: String, _ text: String) -> String? {
        guard let re = try? NSRegularExpression(pattern: pattern, options: .caseInsensitive),
              let m = re.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)), let r = Range(m.range(at: 1), in: text) else { return nil }
        return String(text[r])
    }
}
