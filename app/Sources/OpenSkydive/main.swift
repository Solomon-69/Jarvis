// Entry point. Jarvis shows a Dock tile and a menu bar item (Settings can hide the Dock tile).
// Scripted launches (open -g, the launch options below) never activate it.
//
// Launch options (for scripted checks and screenshots; none of them activates the app):
//   --onboarding-page 0-5                                        first onboarding page (OnboardingView.Page), with --show onboarding
//   --show onboarding|hud|listening|running|tasks|settings|whatsnew|companion|draghelper   open one surface
//   --settings-tab general|shortcuts|voice|model|agents|service|permissions|browsers   first settings pane
//   --settings-search "<text>"                                   open settings with that sidebar search typed
//   --run "<instruction>"                                        send an instruction from the command bar
//   --then "<s>:<instruction>|…"                                 later, send more from the bar ("<s>:" only opens it)
//   --render-brand <dir>                                         write the icon, tiles, menu bar and companion images
//   --quiet                                                      keep every window off the screen, out of the Dock, without hotkeys
//   --update                                                     install the newest version from GitHub into this copy, without a window
//   --update-from <url>                                          with --update: a release list at another address
//   --take-over <dir>                                            act as a downloaded copy, with <dir> as the Applications folder; no window
//   --window-list <file>                                         write "<surface> <windowNumber>" lines
import AppKit

let arguments = CommandLine.arguments

if let i = arguments.firstIndex(of: "--render-brand"), i + 1 < arguments.count {
    do {
        try BrandMark.writeBrand(to: URL(fileURLWithPath: arguments[i + 1]))
        exit(0)
    } catch {
        FileHandle.standardError.write("brand: \(error)\n".data(using: .utf8)!)
        exit(1)
    }
}

// The watcher (PointerGuard): does nothing until the app is gone, then gives the person their own pointer back.
if arguments.contains(PointerGuard.flag) { PointerGuard.wait() }

if arguments.contains("--update") { MainActor.assumeIsolated { Updater.fromCommandLine() } }
if let i = arguments.firstIndex(of: "--take-over"), i + 1 < arguments.count {
    print(Takeover.begin([URL(fileURLWithPath: arguments[i + 1])], downloaded: true, reopen: false) ? "takes over" : "stays")
    exit(0)
}
if let i = arguments.firstIndex(of: "--check-cards"), i + 1 < arguments.count {
    MainActor.assumeIsolated { NSApplication.shared.setActivationPolicy(.accessory) }
    Task { @MainActor in exit(await CardCheck.run(to: URL(fileURLWithPath: arguments[i + 1])) ? 0 : 1) }
    NSApplication.shared.run()
}
// Opened by a person (no options): only one Jarvis on this Mac.
if arguments.count == 1, Takeover.begin() { exit(0) }

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    AppSettings.shared.applyDockPolicy()
    QuietHarness.install()
    app.run()
}
