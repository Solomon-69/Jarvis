import ApplicationServices
import Foundation

/// Hides the Dock for as long as Jarvis runs, when the person asked for it in Settings, and gives it back the way it was: when the setting is
/// switched off, when Jarvis quits, and also when it crashes, because this is a small process of its own that waits for the app to end. What
/// was there before is written down first; should this process be cut off as well, the next start puts it back.
///
/// `JarvisHelper --dock-keeper <pid of the app>` hides and waits; `JarvisHelper --dock-back` only puts back what is written down.
enum DockKeeper {
    private static var note: String { (stateDir() as NSString).appendingPathComponent("dock-before") }

    /// What the Dock's own settings say now.
    private static var hides: Bool? {
        let dock = "com.apple.dock" as CFString
        CFPreferencesAppSynchronize(dock)
        return (CFPreferencesCopyAppValue("autohide" as CFString, dock) as? Bool) ?? false
    }

    /// Does the app in front fill the whole screen, on a desktop of its own?
    private static var fullScreen: Bool {
        let all = AXUIElementCreateSystemWide()
        guard let app = AXHelpers.attr(all, kAXFocusedApplicationAttribute), CFGetTypeID(app) == AXUIElementGetTypeID() else { return true } // nobody knows: later
        guard let win = AXHelpers.attr(app as! AXUIElement, kAXFocusedWindowAttribute), CFGetTypeID(win) == AXUIElementGetTypeID() else { return false }
        return AXHelpers.bool(win as! AXUIElement, "AXFullScreen") == true
    }

    /// By the Dock's own shortcut (Option-Command-D), once: nothing is restarted. True when it is so now. While an app fills the whole screen
    /// macOS takes no notice of it; then it is asked again later.
    @discardableResult private static func hide(_ on: Bool) -> Bool {
        guard hides != on else { return true }
        guard !fullScreen else { return false } // the keys would go to that app
        try? Desk.systemKey(code: 2, mods: ["cmd", "alt"])
        for _ in 0..<24 where hides != on { usleep(50_000) }
        return hides == on
    }

    static func run(_ args: [String]) -> Never {
        if let i = args.firstIndex(of: "--dock-keeper"), i + 1 < args.count, let pid = pid_t(args[i + 1]) { keep(for: pid) }
        back()
        exit(0)
    }

    private static func keep(for app: pid_t) -> Never {
        back() // left over from a time that was cut off
        // It hides already, or cannot be asked: nothing to do, and nothing to put back.
        guard hides == false, (try? "shown".write(toFile: note, atomically: true, encoding: .utf8)) != nil else { exit(0) }
        var done = hide(true)
        let end = { back(); exit(0) }
        for sig in [SIGTERM, SIGINT, SIGHUP] {
            signal(sig, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
            source.setEventHandler(handler: end)
            source.resume()
            held.append(source)
        }
        let gone = DispatchSource.makeProcessSource(identifier: app, eventMask: .exit, queue: .main)
        gone.setEventHandler(handler: end)
        gone.resume()
        held.append(gone)
        if kill(app, 0) != 0 { end() }
        // The person shows the Dock again themselves: then it is theirs, and stays.
        let look = DispatchSource.makeTimerSource(queue: .main)
        look.schedule(deadline: .now() + 3, repeating: 3)
        look.setEventHandler {
            if !done { done = hide(true) } else if hides == false { try? FileManager.default.removeItem(atPath: note); exit(3) }
        }
        look.resume()
        held.append(look)
        dispatchMain()
    }

    nonisolated(unsafe) private static var held: [any DispatchSourceProtocol] = []

    /// Shows the Dock again when it is written down that Jarvis hid it; waits for as long as an app in full screen keeps macOS from doing it.
    private static func back() {
        guard FileManager.default.fileExists(atPath: note) else { return }
        for _ in 0..<20_000 { if hide(false) { break }; sleep(3) }
        try? FileManager.default.removeItem(atPath: note)
    }
}
