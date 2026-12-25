// Working inside other apps (their notes, events, pages) goes through Apple Events, which macOS lets each app allow once, one by one.
// Rather than let those questions come up in the middle of tasks for weeks, "Allow" asks them all in one go: every app on this Mac that
// can be worked with is opened out of sight, macOS asks about it, and the ones opened for this are closed again.
import AppKit
import CoreServices

enum AppsAccess {
    static let ids = ["com.apple.finder", "com.apple.systemevents", "com.apple.Notes", "com.apple.reminders", "com.apple.iCal", "com.apple.mail", "com.apple.MobileSMS", "com.apple.AddressBook",
                      "com.apple.Safari", "com.google.Chrome", "com.apple.Music", "com.apple.Photos", "com.apple.TextEdit", "com.apple.Preview", "com.apple.Pages", "com.apple.Numbers", "com.apple.Keynote", "com.apple.iWork.Pages", "com.apple.iWork.Numbers",
                      "com.apple.iWork.Keynote", "com.apple.QuickTimePlayerX", "com.apple.systempreferences", "com.spotify.client", "com.microsoft.Word", "com.microsoft.Excel", "com.microsoft.Powerpoint"]
    private static let askedKey = "appsAccessAsked", refusedKey = "appsAccessRefused"
    private static let lookLimit: TimeInterval = 3, answerLimit: TimeInterval = 120

    enum Answer: Equatable { case allowed, refused, unasked, notRunning, silent }

    static var installed: [String] { ids.filter { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) != nil } }
    static var asked: Bool { UserDefaults.standard.bool(forKey: askedKey) }

    /// Every app was asked about and none was refused. Remembered, never looked up here: this is read every second for the settings page.
    static var granted: Bool { asked && (UserDefaults.standard.stringArray(forKey: refusedKey) ?? []).isEmpty }

    /// Nothing asked yet, as on a new Mac.
    static func forget() { for k in [askedKey, refusedKey] { UserDefaults.standard.removeObject(forKey: k) } }

    static func answer(_ status: OSStatus) -> Answer {
        switch status {
        case noErr: return .allowed
        case OSStatus(errAEEventNotPermitted): return .refused
        case OSStatus(errAEEventWouldRequireUserConsent): return .unasked
        default: return .notRunning
        }
    }

    /// What macOS says for one app. The call can wait for ever (Spotify does it when it is not running), so it has a thread of its own and a limit.
    static func look(_ id: String, ask: Bool, limit: TimeInterval) async -> Answer {
        await withCheckedContinuation { done in
            let once = Once(done)
            Thread.detachNewThread {
                guard let desc = NSAppleEventDescriptor(bundleIdentifier: id).aeDesc else { return once.give(.notRunning) }
                once.give(answer(AEDeterminePermissionToAutomateTarget(desc, typeWildCard, typeWildCard, ask)))
            }
            DispatchQueue.global().asyncAfter(deadline: .now() + limit) { once.give(.silent) }
        }
    }

    private final class Once: @unchecked Sendable {
        private let lock = NSLock()
        private var done: CheckedContinuation<Answer, Never>?
        init(_ done: CheckedContinuation<Answer, Never>) { self.done = done }
        func give(_ a: Answer) { lock.lock(); let d = done; done = nil; lock.unlock(); d?.resume(returning: a) }
    }

    @MainActor private static var asking = false

    /// Asks for every app, one after another; macOS shows each question once and remembers the answer. Pressed again, it looks once more
    /// at the refused ones and opens the list in System Settings when some still are.
    @MainActor static func askAll(settings: @escaping @MainActor () -> Void) {
        guard !asking else { return }
        asking = true
        let again = asked
        let todo = again ? UserDefaults.standard.stringArray(forKey: refusedKey) ?? [] : installed
        Task { @MainActor in
            var refused: [String] = []
            for id in todo where await ask(id) == .refused { refused.append(id) }
            UserDefaults.standard.set(refused, forKey: refusedKey)
            UserDefaults.standard.set(true, forKey: askedKey)
            asking = false
            if again, !refused.isEmpty { settings() }
        }
    }

    @MainActor private static func ask(_ id: String) async -> Answer {
        var opened: NSRunningApplication?
        if NSRunningApplication.runningApplications(withBundleIdentifier: id).isEmpty, let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: id) {
            let quiet = NSWorkspace.OpenConfiguration()
            quiet.activates = false; quiet.hides = true; quiet.addsToRecentItems = false
            opened = try? await NSWorkspace.shared.openApplication(at: url, configuration: quiet)
        }
        defer { opened?.terminate() }
        for _ in 0 ..< 20 { // an app just opened answers after a moment
            switch await look(id, ask: false, limit: lookLimit) {
            case .unasked: return await look(id, ask: true, limit: answerLimit)
            case .notRunning: try? await Task.sleep(nanoseconds: 250_000_000)
            case let said: return said
            }
        }
        return .notRunning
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
