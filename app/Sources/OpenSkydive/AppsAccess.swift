// Working inside other apps (their notes, events, pages) goes through Apple Events, which macOS lets each app allow once, one by one.
// Rather than let those questions come up in the middle of tasks for weeks, "Allow" asks them all in one go: every app on this Mac that
// can be worked with is opened out of sight, macOS asks about it, and the ones opened for this are closed again.
import AppKit
import CoreServices

enum AppsAccess {
    static let ids = ["com.apple.finder", "com.apple.systemevents", "com.apple.Notes", "com.apple.reminders", "com.apple.iCal", "com.apple.mail", "com.apple.MobileSMS", "com.apple.AddressBook",
                      "com.apple.Safari", "com.google.Chrome", "com.apple.Music", "com.apple.Photos", "com.apple.TextEdit", "com.apple.Preview", "com.apple.iWork.Pages", "com.apple.iWork.Numbers",
                      "com.apple.iWork.Keynote", "com.apple.QuickTimePlayerX", "com.apple.systempreferences", "com.spotify.client", "com.microsoft.Word", "com.microsoft.Excel", "com.microsoft.Powerpoint"]
    private static let key = "appsAccessAsked"

    static var installed: [String] { ids.filter { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) != nil } }

    /// What macOS says for one running app: allowed, refused, not asked yet, or unknown (nil, it is not running).
    private static func allowed(_ id: String, ask: Bool) -> Bool? {
        let target = NSAppleEventDescriptor(bundleIdentifier: id)
        guard let desc = target.aeDesc else { return nil }
        switch AEDeterminePermissionToAutomateTarget(desc, typeWildCard, typeWildCard, ask) {
        case noErr: return true
        case OSStatus(errAEEventNotPermitted), -1744: return false // -1744: the user has not been asked
        default: return nil
        }
    }

    /// Every app was asked about, and none that runs now is refused.
    static var granted: Bool {
        UserDefaults.standard.bool(forKey: key) && installed.allSatisfy { allowed($0, ask: false) != false }
    }

    @MainActor private static var asking = false

    /// Asks for every app, one after another; macOS shows each question once and remembers the answer.
    @MainActor static func askAll() {
        guard !asking else { return }
        asking = true
        Task {
            for id in installed { await ask(id) }
            UserDefaults.standard.set(true, forKey: key)
            asking = false
        }
    }

    @MainActor private static func ask(_ id: String) async {
        let running = !NSRunningApplication.runningApplications(withBundleIdentifier: id).isEmpty
        var opened: NSRunningApplication?
        if !running, let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) {
            let quiet = NSWorkspace.OpenConfiguration()
            quiet.activates = false; quiet.hides = true; quiet.addsToRecentItems = false
            opened = try? await NSWorkspace.shared.openApplication(at: url, configuration: quiet)
        }
        _ = await Task.detached { () -> Bool? in
            for _ in 0 ..< 20 { // an app just opened answers after a moment
                if let answer = allowed(id, ask: true) { return answer }
                try? await Task.sleep(nanoseconds: 250_000_000)
            }
            return nil
        }.value
        opened?.terminate()
    }
}

/// Full Disk Access: files in Mail, Messages, Safari and other apps' folders. macOS has no call that says whether it is on; a file only
/// open with it tells, and trying it puts Jarvis in the list, ready to be switched on.
enum FilesAccess {
    static var granted: Bool {
        let f = open("/Library/Application Support/com.apple.TCC/TCC.db", O_RDONLY)
        guard f >= 0 else { return false }
        close(f)
        return true
    }
}
