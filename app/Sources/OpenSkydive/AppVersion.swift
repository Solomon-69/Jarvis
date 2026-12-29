// This build's version, and the project it is a copy of (Settings > General > About, the About panel).
import AppKit

enum AppVersion {
    static let current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
    /// The original project, credited as its MIT licence asks.
    static let original = URL(string: "https://github.com/Mars-CRM-Agent/OpenSkydive")!

    /// Everything that changed in a version, on GitHub.
    static func page(of version: String) -> URL { URL(string: "https://github.com/Solomon-69/Jarvis/releases/tag/v\(version)")! }

    @MainActor static func showAbout() {
        let credits = NSMutableAttributedString(string: String(ui: "A free, navy-blue copy of OpenSkydive by the OpenSkydive contributors, used under the MIT licence. Not affiliated with OpenAI."),
                                                attributes: [.font: NSFont.systemFont(ofSize: 11), .foregroundColor: NSColor.labelColor])
        NSApp.orderFrontStandardAboutPanel(options: [.credits: credits])
    }
}
