// One Jarvis on each Mac. A version that was just downloaded and opened moves into Applications by itself, takes the place of an older one
// there and opens again from that place; older copies beside it go to the Trash. Settings and permissions stay: same id, same developer,
// same place. Only for a copy that came from the internet or lies in an Applications folder, so a build in a work folder is left alone.
import AppKit

enum Takeover {
    static let folders = [URL(fileURLWithPath: "/Applications"), FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Applications")]

    /// True when another copy takes over and this process must end. `folders`: the main Applications folder first. `downloaded`: nil asks macOS.
    static func begin(_ folders: [URL] = folders, downloaded: Bool? = nil, reopen: Bool = true) -> Bool {
        let me = Bundle.main.bundleURL.resolvingSymlinksInPath(), place = folders[0].appendingPathComponent("Jarvis.app")
        if me.path == place.resolvingSymlinksInPath().path {
            removeOlder(than: AppVersion.current, in: folders, except: me)
            return false
        }
        let inFolder = folders.contains { $0.resolvingSymlinksInPath().path == me.deletingLastPathComponent().path }
        guard inFolder || (downloaded ?? cameFromInternet(me)) else { return false }
        if let there = version(of: place) {
            guard UpdateSwap.isOurs(place) else { return false }
            if !UpdateSource.isNewer(AppVersion.current, than: there) {
                // The one in Applications is as new or newer: use it. It clears this copy away if it lies beside it.
                if reopen { NSWorkspace.shared.open(place) }
                return true
            }
        }
        do {
            let work = try UpdateSwap.workFolder(beside: folders[0])
            let copy = work.appendingPathComponent("Jarvis.app")
            guard UpdateSwap.run("/usr/bin/ditto", "--noqtn", me.path, copy.path), UpdateSwap.isOurs(copy) else { return false }
            let others = reopen ? NSRunningApplication.runningApplications(withBundleIdentifier: Bundle.main.bundleIdentifier ?? "")
                .filter { $0.processIdentifier != getpid() } : []
            try UpdateSwap.replaceAfterQuit(place, with: copy, folder: work, waitFor: others.map(\.processIdentifier) + [getpid()], reopen: reopen)
            others.forEach { $0.terminate() }
            return true
        } catch {
            NSLog("Jarvis: could not move into Applications: \(error)")
            return false
        }
    }

    /// Copies of Jarvis under any name ("Jarvis 2") in the Applications folders that are not newer: to the Trash, where they can be fetched back.
    private static func removeOlder(than mine: String, in folders: [URL], except me: URL) {
        for folder in folders {
            for app in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] {
                guard app.pathExtension == "app", app.resolvingSymlinksInPath().path != me.path, app.lastPathComponent.hasPrefix("Jarvis"),
                      let v = version(of: app), !UpdateSource.isNewer(v, than: mine), UpdateSwap.isOurs(app) else { continue }
                try? FileManager.default.trashItem(at: app, resultingItemURL: nil)
            }
        }
    }

    private static func version(of app: URL) -> String? {
        let info = NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist"))
        guard info?["CFBundleIdentifier"] as? String == Bundle.main.bundleIdentifier else { return nil }
        return info?["CFBundleShortVersionString"] as? String
    }

    private static func cameFromInternet(_ app: URL) -> Bool {
        app.path.contains("/AppTranslocation/") || getxattr(app.path, "com.apple.quarantine", nil, 0, 0, 0) > 0
    }
}
