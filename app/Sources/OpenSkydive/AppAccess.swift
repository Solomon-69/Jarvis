// macOS asks the user once per app before another app may work in it ("Jarvis wants access to control Notes"), and again
// for speech recognition and the Desktop, Documents and Downloads folders. Left alone, each question stops a task in the
// middle (Solomon 2026-12-25), so they are all asked in a row, once: right after the update or the setup. Only the user
// can answer them; a question already answered is not asked again.
import AppKit
import ApplicationServices
import Speech

@MainActor
final class AppAccess: ObservableObject {
    static let shared = AppAccess()
    enum State { case granted, denied, notAsked, unknown }

    /// The apps the service works in with their own scripting: the ones on this Mac.
    static let apps: [(id: String, name: String)] = [
        ("com.apple.systemevents", "System Events"), ("com.apple.finder", "Finder"), ("com.apple.Notes", "Notes"), ("com.apple.iCal", "Calendar"),
        ("com.apple.reminders", "Reminders"), ("com.apple.Safari", "Safari"), ("com.apple.TextEdit", "TextEdit"), ("com.apple.Pages", "Pages"),
        ("com.apple.Numbers", "Numbers"), ("com.apple.Keynote", "Keynote"), ("com.microsoft.Word", "Word"), ("com.microsoft.Excel", "Excel"),
    ].filter { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0.id) != nil }

    @Published private(set) var asking: String?

    /// Asks everything that was never asked, one question after the other. `again`: from the button, also after a first time.
    func askAll(again: Bool = false) {
        let d = UserDefaults.standard
        guard asking == nil, !QuietHarness.on, again || !d.bool(forKey: "appAccessAsked") else { return }
        asking = ""
        Task {
            if SFSpeechRecognizer.authorizationStatus() == .notDetermined {
                await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in SFSpeechRecognizer.requestAuthorization { _ in c.resume() } }
            }
            for app in Self.apps {
                asking = app.name
                await Self.ask(app.id)
            }
            asking = String(ui: "your folders")
            await Task.detached {
                for f in [FileManager.SearchPathDirectory.desktopDirectory, .documentDirectory, .downloadsDirectory] {
                    guard let url = FileManager.default.urls(for: f, in: .userDomainMask).first else { continue }
                    _ = try? FileManager.default.contentsOfDirectory(atPath: url.path) // the first look is what makes macOS ask
                }
            }.value
            asking = nil
            d.set(true, forKey: "appAccessAsked")
        }
    }

    /// One app's question. It has to run to be asked about: it is opened hidden, and closed again if it was not open.
    private static func ask(_ id: String) async {
        let open = NSRunningApplication.runningApplications(withBundleIdentifier: id).first
        var mine: NSRunningApplication?
        if open == nil, let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) {
            let how = NSWorkspace.OpenConfiguration()
            how.activates = false
            how.hides = true
            how.addsToRecentItems = false
            mine = try? await NSWorkspace.shared.openApplication(at: url, configuration: how)
        }
        let state = await Task.detached { status(id, ask: true) }.value
        NSLog("Jarvis: access to \(id): \(state)")
        if id != "com.apple.systemevents" { mine?.terminate() }
    }

    /// What macOS allows for an app; `ask` shows its question and waits for the answer (never on the main thread).
    nonisolated static func status(_ id: String, ask: Bool) -> State {
        let target = NSAppleEventDescriptor(bundleIdentifier: id)
        guard let desc = target.aeDesc else { return .unknown }
        switch AEDeterminePermissionToAutomateTarget(desc, typeWildCard, typeWildCard, ask) {
        case noErr: return .granted
        case OSStatus(errAEEventNotPermitted): return .denied
        case OSStatus(errAEEventWouldRequireUserConsent): return .notAsked
        default: return .unknown // not running
        }
    }
}
