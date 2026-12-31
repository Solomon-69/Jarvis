import AppKit
import Foundation
import OSDNativeSupport

/// The ops for understanding messy speech, for save panels of closing apps and for drafts on a page.
extension Router {
    func newerOp(_ op: String, _ req: [String: Any]) async throws -> [String: Any]? {
        switch op {
        case "understand":
            guard let text = req["text"] as? String, !text.isEmpty else { await Understanding.warm(); return ["warm": true, "missing": Understanding.missing ?? ""] }
            return try await Understanding.lines(text)
        case "texttable": return try TextTable.run(req, pid: (req["app"] as? String).flatMap { AppResolver.findRunning($0) }?.pid)
        case "answer": return await OwnAnswer.answer(req["question"] as? String ?? "")
        case "save_sheet":
            guard let app = AppResolver.findRunning(req["app"] as? String ?? ""), let name = req["name"] as? String, !name.isEmpty else { throw NativeError.invalidArgs("app and name") }
            return SaveSheet.save(pid: app.pid, name: name)
        case "page_part": return PagePart.show(pid: try await requireApp(req).pid, words: req["words"] as? String ?? "")
        case "page_text": return AppResolver.findRunning(req["app"] as? String ?? "").flatMap { PageText.text(pid: $0.pid) }.map { ["text": $0] } ?? [:]
        case "draft": return AppResolver.findRunning(req["app"] as? String ?? "").flatMap { PageDraft.text(pid: $0.pid) }.map { ["text": $0] } ?? [:]
        case "apps": // the apps a person sees in the Dock, Finder and Jarvis left out
            return ["apps": await MainActor.run { NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular && !["com.apple.finder", "com.solomon.macpilot"].contains($0.bundleIdentifier ?? "") }
                .map { ["name": $0.localizedName ?? "", "id": $0.bundleIdentifier ?? "", "front": $0.isActive, "hidden": $0.isHidden] as [String: Any] } }]
        case "hide_app":
            guard let app = AppResolver.findRunning(req["app"] as? String ?? "") else { return ["hidden": false] }
            return ["hidden": await MainActor.run { app.runningApp.hide() }]
        case "grow_file": return try GrowFile.run(path: req["path"] as? String ?? "", parts: req["parts"] as? [String] ?? [], app: req["app"] as? String ?? "com.apple.TextEdit", gap: req["gap"] as? Int ?? 120)
        case "clear_stage": return await ClearStage.run(keep: req["keep"] as? [String] ?? [], front: req["front"] as? Bool ?? false)
        // "ok" is the parcel's own word (it came through) and is written over: an answer is "yes" (28 Dec 2026: "may this be closed?" was always answered with yes).
        case "cancel_box": return ["yes": AppResolver.findRunning(req["app"] as? String ?? "").map { SaveSheet.cancel(pid: $0.pid) } ?? false]
        case "may_close": // nothing unsaved, no box open, no call, recording, film or download (Busy.swift)
            guard let app = AppResolver.findRunning(req["app"] as? String ?? "") else { return ["yes": false] }
            let own = app.runningApp.bundleURL.flatMap { Bundle(url: $0)?.infoDictionary }
            let why = Busy.holdsPages(id: app.runningApp.bundleIdentifier, info: own) ? "its pages and what they keep would be lost" : SaveSheet.unsaved(pid: app.pid) ? "something in it is not saved, or it asks something" : Busy.why(pid: app.pid)
            return ["yes": why == nil, "why": why ?? ""]
        case "opened": return await Opened.look(tabsOf: req["tabs"] as? [String] ?? [])
        case "close_these": return await Opened.close(windows: req["windows"] as? [Int] ?? [], tabs: req["tabs"] as? [String] ?? [])
        case "only_these": return ["yes": AppResolver.findRunning(req["app"] as? String ?? "").map { Opened.only(pid: $0.pid, req["windows"] as? [Int] ?? []) } ?? false]
        default: return nil
        }
    }
}
