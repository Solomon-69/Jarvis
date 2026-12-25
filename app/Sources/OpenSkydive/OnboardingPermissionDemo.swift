// The permissions page's demo, 15 seconds in a loop: what System Settings shows on macOS 27.3 and what to do there. Press + under
// the upper list, confirm, pick Jarvis in the window that opens, and it is in the list switched on. A line below names each step.
import SwiftUI

struct PermissionDemo: View {
    let t: Double
    static let period = 15.0
    static let size = CGSize(width: 400, height: 269)
    private static let window = CGRect(x: 0, y: 0, width: 400, height: 226)
    private static let caption = CGRect(x: 0, y: 235, width: 400, height: 34)
    private static let sidebarWidth: CGFloat = 104
    /// When each step begins.
    private static let confirm = 3.0, pick = 5.8, done = 10.6
    private static let plus = CGPoint(x: 129, y: 125), rest = CGPoint(x: 300, y: 190), finger = CGPoint(x: 336, y: 178)

    private var added: Double { ramp(t, 10.5, 10.8) * (1 - ramp(t, 14.4, 14.8)) }
    private var step: Int { t < Self.confirm ? 0 : t < Self.pick ? 1 : t < Self.done ? 2 : 3 }
    private var confirming: Double { ramp(t, Self.confirm, 3.25) * (1 - ramp(t, 5.4, 5.6)) }
    private var picking: Double { ramp(t, Self.pick, 6.05) * (1 - ramp(t, 10.3, 10.5)) }

    var body: some View {
        DemoStage(size: Self.size) {
            DemoWindow(title: "", frame: Self.window) {
                HStack(spacing: 0) { sidebar; pane }
                    .overlay(Color.black.opacity(0.22 * max(confirming, picking)))
            }
            sheet(PermissionConfirmSheet(pressed: ramp(t, 4.6, 4.9)), shown: confirming)
            sheet(PermissionPickSheet(chosen: t > 7.9, pressed: t > 9.9), shown: picking)
            ClickRipple(t: t, clicks: [(2.5, Self.plus), (7.9, PermissionPickSheet.row), (9.9, PermissionPickSheet.open)])
            DemoPointer(kind: .you, at: pointer)
            stepLine
        }
    }

    /// A dialog drops in from the top of the window, as a sheet does.
    private func sheet(_ content: some View, shown: Double) -> some View {
        content
            .opacity(shown)
            .offset(y: -14 * (1 - shown))
            .position(x: Self.window.midX, y: Self.window.midY + 4)
    }

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 10) {
            bars([58, 44, 52])
            HStack(spacing: 5) {
                RoundedRectangle(cornerRadius: 4).fill(Onb.accent).frame(width: 13, height: 13)
                    .overlay(Image(systemName: "hand.raised.fill").font(.system(size: 7)).foregroundStyle(.white))
                Text("Privacy & Security").font(.system(size: 9, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
            }
            .padding(.horizontal, 4)
            .frame(height: 22)
            .background(RoundedRectangle(cornerRadius: 6).fill(Color.black.opacity(0.08)))
            bars([48, 56])
        }
        .padding(.horizontal, 6)
        .padding(.top, 10)
        .frame(width: Self.sidebarWidth, alignment: .topLeading)
        .frame(maxHeight: .infinity, alignment: .topLeading)
        .background(Color(hex: 0xe6e9f0))
    }

    private func bars(_ widths: [CGFloat]) -> some View {
        ForEach(widths, id: \.self) { w in Capsule().fill(Color.black.opacity(0.1)).frame(width: w, height: 7).padding(.leading, 4) }
    }

    /// The two lists of the real page: the upper one is the one that counts.
    private var pane: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Screen & System Audio Recording").font(.system(size: 12, weight: .bold)).foregroundStyle(.black.opacity(0.82))
                .lineLimit(1).minimumScaleFactor(0.8).frame(height: 20)
            VStack(spacing: 0) {
                listRow(name: nil, on: 1)
                Divider()
                listRow(name: nil, on: 1)
                if added > 0 {
                    Divider()
                    listRow(name: "Jarvis", on: 1).frame(height: 28 * added).clipped().opacity(added)
                        .background(Onb.accent.opacity(0.16 * (1 - ramp(t, 12.4, 13.4))))
                }
                plusMinus(lit: t < Self.confirm ? 0.5 + 0.5 * sin(t * 6) : 0)
            }
            .background(RoundedRectangle(cornerRadius: 7).fill(Color.black.opacity(0.04)))
            .padding(.top, 4)
            Text("System Audio Recording Only").font(.system(size: 10, weight: .semibold)).foregroundStyle(.black.opacity(0.4))
                .lineLimit(1).frame(height: 16).padding(.top, 9)
            plusMinus(lit: 0).opacity(0.5)
                .background(RoundedRectangle(cornerRadius: 7).fill(Color.black.opacity(0.03)))
                .padding(.top, 3)
        }
        .padding(.horizontal, 12)
        .padding(.top, 6)
        .frame(maxHeight: .infinity, alignment: .top)
    }

    private func plusMinus(lit: Double) -> some View {
        HStack(spacing: 9) {
            Image(systemName: "plus").foregroundStyle(lit > 0 ? Onb.accent : .black.opacity(0.6))
                .background(Circle().fill(Onb.accent.opacity(0.28 * lit)).frame(width: 20, height: 20))
            Image(systemName: "minus").foregroundStyle(.black.opacity(0.35))
            Spacer()
        }
        .font(.system(size: 10, weight: .bold)).padding(.horizontal, 8).frame(height: 21)
        .background(Color.black.opacity(0.03))
    }

    private func listRow(name: String?, on: Double) -> some View {
        HStack(spacing: 8) {
            if let name {
                BrandBadge(size: 18)
                Text(verbatim: name).font(.system(size: 11, weight: .semibold)).foregroundStyle(.black.opacity(0.85))
            } else {
                RoundedRectangle(cornerRadius: 5).fill(Color(hex: 0x9aa4b5)).frame(width: 17, height: 17)
                Capsule().fill(Color.black.opacity(0.12)).frame(width: 76, height: 7)
            }
            Spacer()
            DemoSwitch(on: on).scaleEffect(0.86)
        }
        .padding(.horizontal, 8)
        .frame(height: 28)
    }

    /// What to do now, with its number.
    private var stepLine: some View {
        let words: [LocalizedStringKey] = ["Press + under the upper list", "Confirm with Touch ID or your password",
                                           "Pick Jarvis, then press Open", "Done. If macOS asks, press Quit & Reopen"]
        return HStack(spacing: 9) {
            ZStack {
                Circle().fill(Onb.accent)
                if step == 3 { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)) }
                else { Text(verbatim: "\(step + 1)").font(.system(size: 11, weight: .bold)) }
            }
            .foregroundStyle(.white).frame(width: 20, height: 20)
            Text(words[step]).font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.92)).lineLimit(1).minimumScaleFactor(0.75)
            Spacer(minLength: 6)
            HStack(spacing: 4) {
                ForEach(0..<4, id: \.self) { n in
                    Capsule().fill(n <= step ? Onb.accent : Color.white.opacity(0.2)).frame(width: n == step ? 14 : 6, height: 5)
                }
            }
        }
        .padding(.horizontal, 10)
        .frame(width: Self.caption.width, height: Self.caption.height)
        .background(RoundedRectangle(cornerRadius: 12).fill(Color(white: 0.13)))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.white.opacity(0.14)))
        .position(x: Self.caption.midX, y: Self.caption.midY)
    }

    private var pointer: CGPoint {
        let row = PermissionPickSheet.row, open = PermissionPickSheet.open
        return track(t, [(0, Self.rest), (0.8, Self.rest), (2.1, Self.plus), (2.8, Self.plus), (4.0, Self.finger), (5.9, Self.finger),
                         (7.4, row), (8.3, row), (9.4, open), (10.1, open), (11.6, Self.rest)])
    }
}
