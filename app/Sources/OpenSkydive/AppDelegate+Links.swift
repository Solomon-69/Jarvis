// jarvis:// links. Every link goes through LinkInbox, so one that launches the app waits
// for applicationDidFinishLaunching (AppDelegate) before it touches the command bar.
import AppKit

extension AppDelegate {
    /// jarvis://settings (the agents' open_settings tool, a link or `open` in a shell) and
    /// jarvis://permissions come to the front: the user asked for them. jarvis://bar opens the
    /// command bar like a scripted open, without taking typing from the front app; a click on it does.
    /// jarvis://scale (the agents' resize_bar tool) changes the bar's size in place (HUDScale), and
    /// jarvis://set (their change_settings tool) the language and other settings (SettingsLink).
    func application(_ application: NSApplication, open urls: [URL]) {
        handleLinks(links.receive(urls))
    }

    func handleLinks(_ urls: [URL]) {
        for url in urls where url.scheme == "jarvis" {
            switch url.host ?? url.path {
            case "settings": showSettings()
            case "permissions": showOnboarding(page: OnboardingView.Page.permissions)
            case "onboarding":
                showOnboarding(page: settings.onboardingDone ? 0 : settings.onboardingPage)
            case "whats-new": showWhatsNew()
            case "bar" where url.path == "/close": if hud.isVisible { hud.hide() }
            case "bar", "hud": if !hud.isVisible { hud.show(takeKey: false) } // an open bar keeps its focus
            case "scale":
                let s = AppSettings.shared
                if let target = HUDScale.target(of: url, from: s.hudScale) { s.hudScale = target } else { NSLog("Jarvis: unusable link \(url)") }
            case "set": SettingsLink.apply(url, to: settings, model: hud.model)
            default: NSLog("Jarvis: unknown link \(url)")
            }
        }
    }
}
