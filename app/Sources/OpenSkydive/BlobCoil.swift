// How the corner bar opens and closes. It is one movement on one number: the black circle appears behind the mark, unrolls to the left and
// lets its contents out; closing runs it backwards, so everything coils back into the circle, and only then does the circle fade. It
// never overshoots, so nothing is ever outside the shape.
import SwiftUI

struct BlobCoil<Row: View, Mark: View>: View, Animatable {
    /// 0 closed, 1 open.
    var open: CGFloat
    var width: CGFloat
    /// Without movement (Reduce Motion) it only fades.
    var still: Bool
    @ViewBuilder var row: () -> Row
    /// On the left side of the screen everything runs the other way.
    @Environment(\.layoutDirection) private var direction
    /// The mark at a share of its resting size.
    @ViewBuilder var mark: (CGFloat) -> Mark

    var animatableData: AnimatablePair<CGFloat, CGFloat> {
        get { AnimatablePair(open, width) }
        set { open = newValue.first; width = newValue.second }
    }

    /// The first part of the way is the circle's fade, the rest the unrolling.
    private static var fade: CGFloat { 0.22 }

    var body: some View {
        let seen = min(1, max(0, open / Self.fade))
        let out = still ? 1 : min(1, max(0, (open - Self.fade) / (1 - Self.fade)))
        let now = Blob.dot + max(0, width - Blob.dot) * out
        ZStack(alignment: .trailing) {
            if open > 0.001 {
                Capsule().fill(.clear).darkGlass(in: Capsule()).frame(width: now, height: Blob.dot).opacity(seen)
                row()
                    .environment(\.coil, out)
                    .padding(.leading, 18)
                    .frame(width: max(0, width - Blob.dot), height: Blob.dot)
                    .offset(x: (width - Blob.dot) * (1 - out) * 0.92 * (direction == .rightToLeft ? -1 : 1))
                    .frame(width: max(0, now - Blob.dot), height: Blob.dot, alignment: .leading)
                    .clipped()
                    // It goes into the circle, not under it: the last stretch before the mark thins out while it moves.
                    .mask { LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: 1 - 0.45 * (1 - out)), .init(color: out > 0.999 ? .black : .clear, location: 1)],
                                           startPoint: .leading, endPoint: .trailing) }
                    .opacity(min(1, out * 2.2) * seen)
                    .padding(.trailing, Blob.dot)
            }
            mark(1 - 0.18 * (still ? 0 : seen))
        }
        .frame(width: now, height: Blob.dot, alignment: .trailing)
        .contentShape(Capsule())
    }
}

private struct CoilKey: EnvironmentKey { static let defaultValue: CGFloat = 1 }
extension EnvironmentValues {
    /// How far the corner bar is unrolled, for its buttons.
    var coil: CGFloat {
        get { self[CoilKey.self] }
        set { self[CoilKey.self] = newValue }
    }
}

/// A button rolls and shrinks as the bar coils in, the one nearest the mark first.
struct Rolls: ViewModifier {
    @Environment(\.coil) private var coil
    var place: Int
    func body(content: Content) -> some View {
        let t = min(1, max(0, coil * 1.45 - 0.15 * CGFloat(place)))
        content.rotationEffect(.degrees(Double(1 - t) * 150)).scaleEffect(0.35 + 0.65 * t)
    }
}
