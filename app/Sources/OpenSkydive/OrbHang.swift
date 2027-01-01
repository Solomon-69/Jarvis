// What stands under the orb: a plain glass pill whose upper edge the orb just covers, so the two touch. The typing bar stands there too, and
// an answer, a plain black pill, right below that place, always the same.
import SwiftUI

enum UnderOrb {
    /// From the orb's centre down to the pill: the ball reaches 5 points over it, and the words stay clear of it.
    static let begins: CGFloat = Blob.ball / 2 - 5
    /// The pill while Jarvis listens or works, and where an answer begins below it.
    static let height: CGFloat = 32, gap: CGFloat = 6, answer: CGFloat = begins + height + gap
    /// Below the buttons that come out under the pill while Jarvis works.
    static let answerBelowRow: CGFloat = answer + PodRow.tall + gap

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

/// One movement for all that comes from under the orb: shape and content are one piece, which grows from the orb's centre, down and to both sides
/// alike, and goes back the same way. The orb lies over it, so it is never seen to begin. Turned round halfway, it goes on from where it is.
struct GrowsOutOfOrb: ViewModifier {
    static let time: TimeInterval = 0.2
    let out: Bool, size: CGSize, orbX: CGFloat, above: CGFloat, still: Bool

    func body(content: Content) -> some View {
        let from = UnitPoint(x: size.width > 0 ? 0.5 + orbX / size.width : 0.5, y: size.height > 0 ? -above / size.height : 0)
        content
            .scaleEffect(out || still ? 1 : 0.06, anchor: from)
            .animation(still ? nil : out ? .smooth(duration: Self.time) : .easeInOut(duration: Self.time), value: out)
            .opacity(out ? 1 : 0)
            // Solid while it moves: only the last bit, which the orb covers, fades.
            .animation(still ? .easeOut(duration: 0.1) : out ? .linear(duration: 0.03) : .linear(duration: 0.05).delay(Self.time - 0.05), value: out)
    }
}

/// An answer comes out of the orb and goes back into it like the pill does; away from the orb it is simply there.
final class AnswerOut: ObservableObject { @Published var out = false }

struct AnswerOutOfOrb: ViewModifier {
    @ObservedObject var state: AnswerOut
    @ObservedObject var place = HangPlace.answer
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var size = CGSize.zero

    func body(content: Content) -> some View {
        content.onGeometryChange(for: CGSize.self) { $0.size } action: { size = $0 }
            .modifier(GrowsOutOfOrb(out: state.out || place.orbX == nil, size: size, orbX: place.orbX ?? 0, above: UnderOrb.answer - HangPlace.margin, still: still))
    }
}

extension View {
    /// `orbX`: from the middle of this view to the orb. `above`: from its upper edge up to the orb's centre.
    func growsOutOfOrb(_ out: Bool, size: CGSize, orbX: CGFloat, above: CGFloat = UnderOrb.begins, still: Bool) -> some View {
        modifier(GrowsOutOfOrb(out: out, size: size, orbX: orbX, above: above, still: still))
    }
    func underOrb(_ place: HangPlace) -> some View { modifier(StandsUnderOrb(place: place)) }

    /// The Mac's own clear glass: it takes the colour of what is behind it, and its words turn dark on something light.
    @ViewBuilder func pillGlass() -> some View {
        if NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency { background(Capsule().fill(Color(nsColor: .windowBackgroundColor))) } else { glass(in: Capsule()).overlay(Capsule().strokeBorder(Color.white.opacity(0.2), lineWidth: 0.75).allowsHitTesting(false)) }
    }
}
