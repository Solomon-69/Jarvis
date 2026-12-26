// The colour of the whole app: navy blue, and Claude's orange while Claude works the Mac from outside (ClaudeControl in src/claude-control.js).
// One switch: pages read it through BrandPalette while they draw themselves, so SwiftUI draws them again when it turns; the pictures macOS
// keeps for the app (Dock, menu bar, pointer) are changed here and in BluePointer.
import AppKit
import Observation

@Observable final class BrandTheme {
    static let shared = BrandTheme()
    var isClaude = false {
        didSet {
            guard isClaude != oldValue else { return }
            NSApp?.applicationIconImage = isClaude ? Self.dockIcon : nil
            onChange(isClaude)
        }
    }
    /// The menu bar's picture (AppDelegate).
    @ObservationIgnored var onChange: (Bool) -> Void = { _ in }
    @ObservationIgnored private static let dockIcon: NSImage = {
        let isDark = NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
        return BrandMark.appIcon(size: 512, light: !isDark, claude: true)
    }()

    /// A colour of the brand now: the blue one, or the orange one that takes its place.
    static func pick(_ blue: UInt32, _ orange: UInt32) -> UInt32 { shared.isClaude ? orange : blue }
}
