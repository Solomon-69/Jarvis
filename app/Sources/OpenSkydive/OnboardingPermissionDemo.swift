// The permissions page's demo, 9 seconds in a loop: a System Settings privacy list; your pointer presses + and Jarvis joins
// the list, switched on.
import SwiftUI

struct PermissionDemo: View {
    let t: Double
    static let period = 9.0
    static let size = CGSize(width: 400, height: 269)
    static let window = CGRect(x: 0, y: 0, width: 400, height: 269)
    static let plus = CGPoint(x: 151, y: 246)
    static let rest = CGPoint(x: 300, y: 214)

    private var added: Double { ramp(t, 2.5, 2.8) * (1 - ramp(t, 8.3, 8.8)) }

    var body: some View {
        DemoStage(size: Self.size) {
            DemoWindow(title: "", frame: Self.window) {
                HStack(spacing: 0) { sidebar; pane }
            }
            ClickRipple(t: t, clicks: [(2.3, Self.plus)])
            DemoPointer(kind: .you, at: pointer)
        }
    }

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach([70, 54, 62], id: \.self) { w in
                Capsule().fill(Color.black.opacity(0.1)).frame(width: CGFloat(w), height: 7)
            }
            HStack(spacing: 6) {
                RoundedRectangle(cornerRadius: 4).fill(Onb.accent).frame(width: 14, height: 14)
                    .overlay(Image(systemName: "hand.raised.fill").font(.system(size: 8)).foregroundStyle(.white))
                Text("Privacy & Security").font(.system(size: 10, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
            }
            .padding(.horizontal, 5)
            .frame(height: 24)
            .background(RoundedRectangle(cornerRadius: 6).fill(Color.black.opacity(0.08)))
            ForEach([58, 66], id: \.self) { w in
                Capsule().fill(Color.black.opacity(0.1)).frame(width: CGFloat(w), height: 7)
            }
        }
        .padding(.horizontal, 8)
        .padding(.top, 12)
        .frame(width: 124, alignment: .topLeading)
        .frame(maxHeight: .infinity, alignment: .topLeading)
        .background(Color(hex: 0xe6e9f0))
    }

    private var pane: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Screen Recording").font(.system(size: 13, weight: .bold)).foregroundStyle(.black.opacity(0.8))
                .frame(height: 24)
            VStack(spacing: 0) {
                listRow(icon: Color(hex: 0x9aa4b5), name: nil, on: 1)
                Divider()
                listRow(icon: Color(hex: 0x9aa4b5), name: nil, on: 0)
                if added > 0 {
                    Divider()
                    listRow(icon: nil, name: "Jarvis", on: added)
                        .opacity(added)
                        .background(Onb.ember.opacity(0.12 * (1 - ramp(t, 4.0, 5.0)) * added))
                }
                Spacer(minLength: 0)
                Divider()
                HStack(spacing: 9) {
                    Image(systemName: "plus").foregroundStyle(Onb.accent)
                        .background(Circle().fill(Onb.accent.opacity(0.2 * (1 - ramp(t, 2.3, 3.2)))).frame(width: 20, height: 20))
                    Image(systemName: "minus").foregroundStyle(.black.opacity(0.35))
                    Spacer()
                }
                .font(.system(size: 11, weight: .bold)).padding(.horizontal, 8).frame(height: 22)
            }
            .background(RoundedRectangle(cornerRadius: 8).fill(Color.black.opacity(0.035)))
            .padding(.top, 14)
        }
        .padding(.horizontal, 14)
        .padding(.top, 8)
        .padding(.bottom, 12)
    }

    private func listRow(icon: Color?, name: String?, on: Double) -> some View {
        HStack(spacing: 8) {
            if let icon {
                RoundedRectangle(cornerRadius: 5).fill(icon).frame(width: 18, height: 18)
            } else {
                BrandBadge(size: 20)
            }
            if let name {
                Text(verbatim: name).font(.system(size: 11, weight: .medium)).foregroundStyle(.black.opacity(0.85))
            } else {
                Capsule().fill(Color.black.opacity(0.12)).frame(width: 80, height: 7)
            }
            Spacer()
            DemoSwitch(on: on)
        }
        .padding(.horizontal, 10)
        .frame(height: 34)
    }

    private var pointer: CGPoint {
        track(t, [(0, Self.rest), (0.8, Self.rest), (2.0, Self.plus), (2.6, Self.plus), (3.8, Self.rest)])
    }
}
