// Menu bar item and the wiring between the service supervisor, the HUD, onboarding and settings.
import AppKit
import Combine
import SwiftUI

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    let settings = AppSettings.shared
    let supervisor = ServiceSupervisor()
    private(set) var hud: HUDController!
    private var statusItem: NSStatusItem!
    private var onboarding: NSWindow?
    private var settingsWindow: NSWindow?
    private var whatsNewWindow: NSWindow?
    private let hotkeys = HotkeyCenter()
    private let sigterm = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
    /// jarvis:// links received before launch finished (AppDelegate+Links).
    var links = LinkInbox()

    private var subs = Set<AnyCancellable>()

    func applicationDidFinishLaunching(_ note: Notification) {
        PointerSkin.prepare()
        hud = HUDController(settings: settings, supervisor: supervisor)
        hud.onOpenSettings = { [weak self] in self?.showSettings() }
        hud.model.openPermissions = { [weak self] in self?.showOnboarding(page: OnboardingView.Page.permissions) }
        // SIGTERM (kill, launchd, logout) goes through terminate so an owned service is stopped too.
        signal(SIGTERM, SIG_IGN)
        sigterm.setEventHandler { NSApp.terminate(nil) }
        sigterm.resume()
        if !QuietHarness.on { installStatusItem() }
        MainMenu.install(target: self)
        PermissionRepair.run(known: settings.onboardingDone)
        supervisor.start()
        // A scripted launch (a screenshot or check, maybe of a copy outside /Applications) leaves the login item alone.
        if !scripted { LoginItem.apply() }
        // Every question macOS has about other apps, in a row, instead of one in the middle of each task.
        settings.$onboardingDone.filter { $0 }.first().sink { _ in Task { @MainActor in AppAccess.shared.askAll() } }.store(in: &subs)
        registerHotkeys()
        NotificationCenter.default.addObserver(forName: AppSettings.hotkeysChanged, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.registerHotkeys() }
        }
        NotificationCenter.default.addObserver(forName: AppLanguage.changed, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.languageChanged() }
        }
        if let instruction = launchOption("--run") {
            // Scripted end-to-end check: type an instruction into the command bar and send it.
            hud.show(takeKey: false)
            hud.model.text = instruction
            hud.model.submit()
            writeWindowList(surface: "run")
            for (delay, next) in Self.later(launchOption("--then")) {
                DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                    self?.hud.show(takeKey: false)
                    guard !next.isEmpty else { return } // "30:" only opens the bar
                    self?.hud.model.text = next
                    self?.hud.model.submit()
                }
            }
        } else if arguments.contains("--voice") {
            // Scripted end-to-end check: voice mode, fed from OPENSKYDIVE_VOICE_FILE instead of the microphone.
            // Voice engines that stream through the service (local models) need it up first.
            hud.show(takeKey: false)
            let base = supervisor.baseURL, model = hud.model
            Task { @MainActor in
                for _ in 0..<60 {
                    if let (_, r) = try? await URLSession.shared.data(from: base.appendingPathComponent("health")),
                       (r as? HTTPURLResponse)?.statusCode == 200 { break }
                    try? await Task.sleep(nanoseconds: 500_000_000)
                }
                model.startVoice(continuous: true)
            }
            writeWindowList(surface: "voice")
        } else if let surface = launchOption("--show") {
            show(surface: surface)
        } else if !settings.onboardingDone || !Permissions.requiredGranted {
            showOnboarding(activate: false, page: settings.onboardingDone ? OnboardingView.Page.permissions : settings.onboardingPage)
        } else if WhatsNewFeed.hasUnseen {
            // Once per release, after onboarding: what changed since the last one this user saw.
            showWhatsNew(activate: false)
        }
        // Links that launched the app waited for the command bar (LinkInbox); they come last, in order.
        handleLinks(links.open())
    }

    private var scripted: Bool { ["--run", "--voice", "--show"].contains(where: arguments.contains) }

    /// A click on the Dock tile opens Settings, never the text bar: talking starts with "Hey Jarvis", the circle or a key.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if onboarding?.isVisible != true { openSettings() }
        return true
    }

    func applicationWillTerminate(_ note: Notification) {
        PointerSkin.takeOff()
        supervisor.stopOwnedService()
    }

    // MARK: Surfaces

    func show(surface: String) {
        switch surface {
        case "onboarding": showOnboarding(activate: false, page: Int(launchOption("--onboarding-page") ?? "") ?? 0)
        case "settings": showSettings(activate: false)
        case "whatsnew", "whats-new": showWhatsNew(activate: false)
        case "hud": hud.show(takeKey: false)
        case "listening": hud.show(takeKey: false); hud.model.previewListening()
        case "running": hud.show(takeKey: false); hud.model.previewRunning()
        case "failed": hud.show(takeKey: false); hud.model.previewFailed()
        case "tasks": hud.show(takeKey: false); hud.model.previewTasks()
        case "shortcuts": SettingsView.request(.shortcuts); showSettings(activate: false)
        case "model": SettingsView.request(.model); showSettings(activate: false)
        case "voice": SettingsView.request(.voice); showSettings(activate: false)
        case "typing", "steer", "stopped", "finished", "output", "thinking", "nomodel", "permission": hud.show(takeKey: false); hud.model.preview(surface)
        case "companion": hud.companion.preview()
        case "blob-demo":
            // Every face in turn, for sampled frames of its animation: opens at 2 s, closes, runs, listens.
            hud.blob.sync()
            let steps: [(Double, () -> Void)] = [(2, { self.hud.blob.state.hovering = true }), (4, { self.hud.blob.state.hovering = false }),
                                                 (5, { self.hud.model.previewRunning() }), (7, { self.hud.model.phase = .idle }), (8, { self.hud.model.previewListening() })]
            for (at, run) in steps { DispatchQueue.main.asyncAfter(deadline: .now() + at, execute: run) }
        case "blob", "blob-open", "blob-running", "blob-listening":
            if surface == "blob-running" { hud.model.previewRunning() }
            if surface == "blob-listening" { hud.model.previewListening() }
            hud.blob.sync()
            hud.blob.state.hovering = surface == "blob-open"
        case "draghelper":
            if QuietHarness.on { DragHelper.shared.preview(); break }
            NSWorkspace.shared.open(Permission.accessibility.settingsURL, configuration: Self.background)
            DragHelper.shared.present(for: .accessibility)
        default: NSLog("Jarvis: unknown surface \(surface)")
        }
        writeWindowList(surface: surface)
    }

    /// Opens onboarding on `page` (OnboardingView.Page: welcome, edition, setup, permissions, voice, shortcuts); an open
    /// window keeps its page.
    /// Finishing it opens the command bar, ready for the first task; the MCP-agent link finishes it and opens
    /// Settings › Agents instead.
    func showOnboarding(activate: Bool = true, page: Int = 0) {
        if onboarding?.isVisible != true {
            let view = OnboardingView(startPage: page, onFinish: { [weak self] in
                self?.finishOnboarding()
                self?.hud.show()
            }, openSettings: { [weak self] pane in
                if pane == .agents { self?.finishOnboarding() }
                SettingsView.request(pane)
                self?.showSettings()
            })
            if let w = onboarding {
                w.contentView = NSHostingView(rootView: LocalizedRoot { view })
            } else {
                let w = makeWindow(title: String(ui: "Welcome to Jarvis"), view: view, size: Onb.size)
                w.titleVisibility = .hidden
                w.isMovableByWindowBackground = true
                w.backgroundColor = NSColor(white: 0.04, alpha: 1)
                onboarding = w
            }
        }
        present(onboarding!, activate: activate)
    }

    private func finishOnboarding() {
        // A new user learns the current app here, so this release's What's New is not shown to them.
        if !settings.onboardingDone { WhatsNewFeed.markSeen() }
        settings.onboardingDone = true
        settings.onboardingPage = 0
        onboarding?.close()
        onboarding?.contentView = nil
        onboarding = nil
        registerHotkeys()
    }

    /// The SwiftUI windows rebuild themselves (LocalizedRoot); AppKit titles and the main menu are set again here.
    private func languageChanged() {
        MainMenu.install(target: self)
        onboarding?.title = String(ui: "Welcome to Jarvis")
        settingsWindow?.title = String(ui: "Jarvis Settings")
        whatsNewWindow?.title = String(ui: "What's New")
    }

    @objc func showSettings(activate: Bool = true) {
        if settingsWindow == nil {
            let view = SettingsView(supervisor: supervisor, onboarding: { [weak self] in self?.showOnboarding(page: OnboardingView.Page.permissions) })
            settingsWindow = makeWindow(title: String(ui: "Jarvis Settings"), view: view, size: NSSize(width: 640, height: 600))
        }
        present(settingsWindow!, activate: activate)
    }

    /// The updates of the bundled feed (WhatsNewView); opening it records the newest release as seen.
    @objc func showWhatsNew(activate: Bool = true) {
        guard let feed = WhatsNewFeed.shared else { return }
        if whatsNewWindow == nil {
            whatsNewWindow = makeWindow(title: String(ui: "What's New"), view: WhatsNewView(feed: feed), size: WhatsNewView.size)
        }
        WhatsNewFeed.markSeen()
        present(whatsNewWindow!, activate: activate)
    }

    private static var background: NSWorkspace.OpenConfiguration {
        let c = NSWorkspace.OpenConfiguration()
        c.activates = false
        return c
    }

    private func makeWindow<V: View>(title: String, view: V, size: NSSize) -> NSWindow {
        let w = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                         styleMask: [.titled, .closable, .miniaturizable, .fullSizeContentView],
                         backing: .buffered, defer: false)
        w.title = title
        w.titlebarAppearsTransparent = true
        w.isReleasedWhenClosed = false
        w.contentView = NSHostingView(rootView: LocalizedRoot { view })
        w.center()
        return w
    }

    /// User-initiated opens activate the app; scripted opens (launch options) only order front.
    private func present(_ w: NSWindow, activate: Bool) {
        if activate {
            NSApp.activate(ignoringOtherApps: true)
            w.makeKeyAndOrderFront(nil)
        } else {
            w.orderFrontRegardless()
        }
    }

    // MARK: Hotkeys

    private func registerHotkeys() {
        if QuietHarness.on { return }
        hotkeys.unregisterAll()
        var unavailable: Set<String> = []
        if !hotkeys.register(settings.launcherHotkey, action: { [weak self] in self?.hud.toggle() }) {
            unavailable.insert(settings.launcherHotkey.display)
        }
        if !hotkeys.register(settings.stopHotkey, action: { [weak self] in self?.hud.model.stop() }) {
            unavailable.insert(settings.stopHotkey.display)
        }
        if settings.unavailableHotkeys != unavailable { settings.unavailableHotkeys = unavailable }
        hud.watchVoiceKey(VoiceKey(rawValue: settings.voiceKey) ?? .standard)
    }

    // MARK: Status item

    private func installStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem.button?.image = BrandMark.menuBarImage()
        BrandTheme.shared.onChange = { [weak self] on in self?.statusItem.button?.image = on ? BrandMark.claudeMenuBarImage() : BrandMark.menuBarImage() }
        let menu = NSMenu()
        menu.delegate = self
        statusItem.menu = menu
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        menu.addItem(.sectionHeader(title: supervisor.menuLine)) // small and grey, so it does not make the menu wide
        menu.addItem(.separator())
        menu.addItem(item(String(ui: "Open"), #selector(toggleHUD), hotkey: settings.launcherHotkey))
        menu.addItem(item(String(ui: "Stop"), #selector(stopRun), hotkey: settings.stopHotkey))
        menu.addItem(.separator())
        menu.addItem(item(String(ui: "Permissions…"), #selector(openOnboarding)))
        if WhatsNewFeed.shared != nil { menu.addItem(item(String(ui: "What's New"), #selector(openWhatsNew))) }
        menu.addItem(item(String(ui: "Settings…"), #selector(openSettings), key: ","))
        menu.addItem(item(String(ui: "About Jarvis"), #selector(showAbout)))
        menu.addItem(.separator())
        menu.addItem(item(String(ui: "Quit Jarvis"), #selector(quit), key: "q"))
    }

    private func item(_ title: String, _ action: Selector, key: String = "") -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.target = self
        return i
    }

    /// The hotkey is told while the pointer rests on the line: beside the words it made the menu half as wide again.
    private func item(_ title: String, _ action: Selector, hotkey: KeyCombo) -> NSMenuItem {
        let i = item(title, action)
        i.toolTip = hotkey.display
        return i
    }

    @objc func toggleHUD() { hud.toggle() }
    @objc private func stopRun() { hud.model.stop() }
    @objc func openOnboarding() { showOnboarding(page: OnboardingView.Page.permissions) }
    @objc func openSettings() { showSettings() }
    @objc func openWhatsNew() { showWhatsNew() }
    @objc func showAbout() { NSApp.activate(ignoringOtherApps: true); AppVersion.showAbout() }
    @objc private func quit() { NSApp.terminate(nil) }

    // MARK: Launch options

    /// `--then "20:刚才说什么|50:来不及看"`: instructions a scripted check sends later, with their delays in seconds; "30:" only opens the bar.
    private static func later(_ spec: String?) -> [(TimeInterval, String)] {
        (spec ?? "").split(separator: "|").compactMap { item in
            let parts = item.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
            guard parts.count == 2, let s = TimeInterval(parts[0]) else { return nil }
            return (s, String(parts[1]))
        }
    }

    private func launchOption(_ name: String) -> String? {
        guard let i = arguments.firstIndex(of: name), i + 1 < arguments.count else { return nil }
        return arguments[i + 1]
    }

    /// Writes the window numbers of the visible app windows (status items and hidden system windows excluded) so a script can capture them by id.
    /// `--snapshot-delay <seconds>` (default 2) waits longer, for a scripted run that takes a while to end.
    private func writeWindowList(surface: String) {
        guard let path = launchOption("--window-list") else { return }
        let delay = launchOption("--snapshot-delay").flatMap(Double.init) ?? 2.0
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
            let windows = NSApp.windows.filter { $0.isVisible && !(String(describing: type(of: $0)).contains("StatusBar")) }
            let lines = windows.map { w in
                "\(surface) \(w.windowNumber) \(type(of: w)) \(Int(w.frame.width))x\(Int(w.frame.height)) key=\(w.isKeyWindow)"
            }
            try? (lines.joined(separator: "\n") + "\n").write(toFile: path, atomically: true, encoding: .utf8)
            if let dir = self.launchOption("--snapshot-dir") { WindowSnapshot.write(windows, surface: surface, to: dir) }
        }
    }
}
