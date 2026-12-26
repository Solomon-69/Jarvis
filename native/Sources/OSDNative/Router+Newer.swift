import AppKit
import Foundation

/// The ops for understanding messy speech, for save panels of closing apps and for drafts on a page.
extension Router {
    func newerOp(_ op: String, _ req: [String: Any]) async throws -> [String: Any]? {
        switch op {
        case "understand":
            guard let text = req["text"] as? String, !text.isEmpty else { await Understanding.warm(); return ["warm": true, "missing": Understanding.missing ?? ""] }
            return try await Understanding.lines(text)
        case "save_sheet":
            guard let app = AppResolver.findRunning(req["app"] as? String ?? ""), let name = req["name"] as? String, !name.isEmpty else { throw NativeError.invalidArgs("app and name") }
            return SaveSheet.save(pid: app.pid, name: name)
        case "draft": return AppResolver.findRunning(req["app"] as? String ?? "").flatMap { PageDraft.text(pid: $0.pid) }.map { ["text": $0] } ?? [:]
        default: return nil
        }
    }
}
