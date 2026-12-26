// What stands under the orb: a plain glass pill whose upper edge the orb just covers, so the two touch. The typing bar stands there too, and
// an answer, a plain black pill, right below that place, always the same.
import SwiftUI

enum UnderOrb {
    /// From the orb's centre down to the pill: the ball reaches 5 points over it, and the words stay clear of it.
    static let begins: CGFloat = Blob.ball / 2 - 5
    /// The pill while Jarvis listens or works, and where an answer begins below it.
    static let height: CGFloat = 32, answer: CGFloat = begins + height + 6

    /// How far a body of `width` moves aside with the orb near an edge of its panel, so that it stays whole.
    static func shift(_ orbX: CGFloat, _ width: CGFloat, in panel: CGFloat) -> CGFloat {
        let room = max(0, (panel - width) / 2 - 8)
        return min(max(orbX, -room), room)
    }
}

/// Where the orb is over a panel that stands under it, in that panel's own points.
final class HangPlace: ObservableObject {
    /// From the panel's middle to the orb; nil: it does not stand there.
    @Published var orbX: CGFloat? = 0
    var panelWidth: CGFloat = 0
    static let bar = HangPlace(), answer = HangPlace()
    /// The clear edge of those panels.
    static let margin: CGFloat = 14

    /// The panel's frame for the orb at `orb`, whose body begins at `top`: on the screen from side to side. It notes the orb's place in it.
    @MainActor func frame(_ size: NSSize, orb: NSPoint, top: NSPoint, scale s: CGFloat, screen f: NSRect) -> NSRect {
        let x = min(max(orb.x - size.width / 2, f.minX), f.maxX - size.width)
        panelWidth = size.width / s
        orbX = (orb.x - (x + size.width / 2)) / s
        return NSRect(x: x, y: top.y + Self.margin * s - size.height, width: size.width, height: size.height)
    }
}

private struct StandsUnderOrb: ViewModifier {
    @ObservedObject var place: HangPlace
    @State private var width: CGFloat = 0

    func body(content: Content) -> some View {
        content.onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .offset(x: place.orbX.map { UnderOrb.shift($0, width, in: place.panelWidth) } ?? 0)
    }
}

extension View {
    func underOrb(_ place: HangPlace) -> some View { modifier(StandsUnderOrb(place: place)) }

    /// The Mac's own clear glass: it takes the colour of what is behind it, and its words turn dark on something light.
    @ViewBuilder func pillGlass() -> some View {
        if NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency { background(Capsule().fill(Color(nsColor: .windowBackgroundColor))) } else { glass(in: Capsule()).overlay(Capsule().strokeBorder(Color.white.opacity(0.2), lineWidth: 0.75).allowsHitTesting(false)) }
    }
}
