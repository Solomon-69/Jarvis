// Glass surfaces: Liquid Glass on macOS 26 and later, a translucent material before that.
import SwiftUI

extension View {
    @ViewBuilder
    func glass<S: Shape>(in shape: S, tint: Color? = nil) -> some View {
        if #available(macOS 26.0, *) {
            self.glassEffect(tint.map { Glass.regular.tint($0) } ?? .regular, in: shape)
        } else {
            self.background(.ultraThinMaterial, in: shape)
                .overlay(shape.stroke(Color.white.opacity(0.18), lineWidth: 0.8))
        }
    }
}

extension View {
    /// The command bar's one surface: solid black with light content, whatever the system appearance; nothing shows through.
    func darkGlass<S: Shape>(in shape: S) -> some View {
        self.background(shape.fill(Color(white: 0.035)))
            .overlay(shape.stroke(Color.white.opacity(0.13), lineWidth: 0.8))
            .environment(\.colorScheme, .dark)
    }
}

/// The app icon as a SwiftUI image: the bundled design/ icon, or the drawn fallback outside a bundle.
struct BrandBadge: View {
    var size: CGFloat = 22
    private var icon: NSImage {
        if BrandTheme.shared.guest != .nobody { return BrandMark.appIcon(size: 256, guest: BrandTheme.shared.guest) }
        return Bundle.main.url(forResource: "AppIcon", withExtension: "icns") != nil ? NSApp.applicationIconImage : BrandMark.appIcon(size: size * 2)
    }
    var body: some View {
        Image(nsImage: icon)
            .resizable()
            .frame(width: size, height: size)
    }
}

/// The app's tile as it names itself (Settings sidebar, What's New): white by day and black at night, as the
/// Dock draws the bundle icon, edge to edge so it lines up with the icons beside it. The tiles are
/// design/icon/OpenSkydive-tile-{light,dark}.png; a bundle without them shows the bundle icon.
struct AppIconTile: View {
    var size: CGFloat
    @Environment(\.colorScheme) private var scheme

    private static func image(_ name: String) -> NSImage? {
        Bundle.main.url(forResource: name, withExtension: "png").flatMap(NSImage.init(contentsOf:))
    }
    private static let light = image("AppTile-light")
    private static let dark = image("AppTile-dark") ?? light
    private static let claudeLight = BrandMark.appIcon(size: 256, light: true, tileOnly: true, guest: .claude), claudeDark = BrandMark.appIcon(size: 256, tileOnly: true, guest: .claude), codexLight = BrandMark.appIcon(size: 256, light: true, tileOnly: true, guest: .codex), codexDark = BrandMark.appIcon(size: 256, tileOnly: true, guest: .codex)
    private static let fallback = Bundle.main.bundleIdentifier == nil ? BrandMark.appIcon(size: 128) : NSApp.applicationIconImage!

    var body: some View {
        Image(nsImage: BrandTheme.shared.guest == .codex ? (scheme == .dark ? Self.codexDark : Self.codexLight) : BrandTheme.shared.isClaude ? (scheme == .dark ? Self.claudeDark : Self.claudeLight) : (scheme == .dark ? Self.dark : Self.light) ?? Self.fallback)
            .resizable()
            .interpolation(.high)
            .frame(width: size, height: size)
    }
}
