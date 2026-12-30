// The colour of the whole app: navy blue, Claude's orange while Claude works the Mac from outside, and black while Codex does (ClaudeControl in
// src/claude-control.js).
// One switch: pages read it through BrandPalette while they draw themselves, so SwiftUI draws them again when it turns; the pictures macOS
// keeps for the app (Dock, menu bar, pointer) are changed here and in BluePointer.
import AppKit
import Observation

@Observable final class BrandTheme {
    static let shared = BrandTheme()
    enum Guest: String {
        case nobody, claude, codex
        /// What the orb's shader takes: 0 blue, 1 orange, -1 black.
        var warm: Float { self == .claude ? 1 : self == .codex ? -1 : 0 }
        /// Who a program says it is ("claude-code", "codex-mcp-client"); without a name it is Claude, as before.
        init(client: String?) { self = client?.lowercased().hasPrefix("codex") == true ? .codex : .claude }
    }
    var guest = Guest.nobody {
        didSet {
            guard guest != oldValue else { return }
            NSApp?.applicationIconImage = guest == .nobody ? nil : guest == .claude ? Self.dockIcon : Self.blackIcon
            onChange(guest)
        }
    }
    var isClaude: Bool { guest == .claude }
    /// The menu bar's picture (AppDelegate).
    @ObservationIgnored var onChange: (Guest) -> Void = { _ in }
    @ObservationIgnored private static let dockIcon = icon(.claude)
    @ObservationIgnored private static let blackIcon = icon(.codex)
    private static func icon(_ guest: Guest) -> NSImage {
        let isDark = NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
        return BrandMark.appIcon(size: 512, light: !isDark, guest: guest)
    }

    /// A colour of the brand now: the blue one, or the orange or black one that takes its place.
    static func pick(_ blue: UInt32, _ orange: UInt32, _ black: UInt32) -> UInt32 { shared.guest == .codex ? black : shared.isClaude ? orange : blue }
}
