// The menu bar item and its menu.
import AppKit

extension AppDelegate {
    // MARK: Status item

    func installStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem.button?.image = BrandMark.menuBarImage()
        BrandTheme.shared.onChange = { [weak self] guest in self?.statusItem.button?.image = guest == .claude ? BrandMark.claudeMenuBarImage() : BrandMark.menuBarImage() }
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
        menu.addItem(item(String(ui: "Check for Updates…"), #selector(checkForUpdates)))
        menu.addItem(item(String(ui: "About Jarvis"), #selector(showAbout)))
        menu.addItem(.separator())
        menu.addItem(item(String(ui: "Quit Jarvis"), #selector(quit), key: "q"))
    }

    func item(_ title: String, _ action: Selector, key: String = "") -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.target = self
        return i
    }

    /// The hotkey is told while the pointer rests on the line: beside the words it made the menu half as wide again.
    func item(_ title: String, _ action: Selector, hotkey: KeyCombo) -> NSMenuItem {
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
}
