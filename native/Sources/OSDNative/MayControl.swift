import AppKit
import Foundation

/// Whether macOS lets Jarvis send Apple Events to an app: "yes", "no", "ask" (the person has not been asked), or "off" (not running, so
/// macOS cannot tell). With `ask`, macOS shows its question and this waits for the person's answer.
enum MayControl {
    static func state(_ app: String, ask: Bool) async -> String {
        let running = NSWorkspace.shared.runningApplications.first { $0.bundleIdentifier?.caseInsensitiveCompare(app) == .orderedSame }
            ?? NSWorkspace.shared.runningApplications.first { $0.bundleURL?.deletingPathExtension().lastPathComponent.caseInsensitiveCompare(app) == .orderedSame }
        guard let id = running?.bundleIdentifier else { return "off" }
        return await withCheckedContinuation { done in
            DispatchQueue.global().async {
                let target = NSAppleEventDescriptor(bundleIdentifier: id)
                guard let desc = target.aeDesc else { return done.resume(returning: "off") }
                switch AEDeterminePermissionToAutomateTarget(desc, typeWildCard, typeWildCard, ask) {
                case noErr: done.resume(returning: "yes")
                case OSStatus(errAEEventNotPermitted): done.resume(returning: "no")
                case OSStatus(errAEEventWouldRequireUserConsent): done.resume(returning: "ask")
                default: done.resume(returning: "off")
                }
            }
        }
    }
}
