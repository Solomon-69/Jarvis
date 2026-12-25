// System Settings as the permissions demo draws it: the sidebar, the Privacy & Security page, and a list with its + and -.
import SwiftUI

struct PrivacySidebar: View {
    var body: some View {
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
        .frame(width: 104, alignment: .topLeading)
        .frame(maxHeight: .infinity, alignment: .topLeading)
        .background(Color(hex: 0xe6e9f0))
    }

    private func bars(_ widths: [CGFloat]) -> some View {
        ForEach(widths, id: \.self) { w in Capsule().fill(Color.black.opacity(0.1)).frame(width: w, height: 7).padding(.leading, 4) }
    }
}

private struct PaneTitle: View {
    let title: LocalizedStringKey
    var body: some View {
        Text(title).font(.system(size: 12, weight: .bold)).foregroundStyle(.black.opacity(0.82)).lineLimit(1).minimumScaleFactor(0.8).frame(height: 20)
    }
}

/// The page the link opens on macOS 27.3 when it is meant for Full Disk Access.
struct PrivacyPage: View {
    let pressed: Bool
    private static let rows: [(String, LocalizedStringKey)] = [
        ("gearshape.2.fill", "Automation"), ("externaldrive.fill", "Full Disk Access"), ("keyboard.fill", "Input Monitoring"),
        ("record.circle", "Screen & System Audio Recording"), ("square.stack.3d.up.fill", "System & App Protection Override"),
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            PaneTitle(title: "Privacy & Security")
            VStack(spacing: 0) {
                ForEach(Self.rows.indices, id: \.self) { n in
                    if n > 0 { Divider() }
                    HStack(spacing: 8) {
                        Image(systemName: Self.rows[n].0).font(.system(size: 10)).foregroundStyle(n == 1 ? Onb.accent : .black.opacity(0.45)).frame(width: 18)
                        Text(Self.rows[n].1).font(.system(size: 11, weight: n == 1 ? .semibold : .regular)).foregroundStyle(.black.opacity(n == 1 ? 0.9 : 0.55))
                            .lineLimit(1).minimumScaleFactor(0.8)
                        Spacer()
                        Image(systemName: "chevron.right").font(.system(size: 9, weight: .semibold)).foregroundStyle(.black.opacity(0.35))
                    }
                    .padding(.horizontal, 8).frame(height: 27)
                    .background(n == 1 ? Onb.accent.opacity(pressed ? 0.28 : 0.1) : .clear)
                }
            }
            .background(Color.black.opacity(0.04))
            .clipShape(RoundedRectangle(cornerRadius: 7))
        }
        .padding(.horizontal, 12)
        .padding(.top, 6)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

/// A page with a list of apps, + and - under it, and Jarvis coming into the list. Screen Recording has a second list that does not count.
struct PrivacyList: View {
    let title: LocalizedStringKey
    let added: Double, glow: Double
    var switches = true
    var lower: LocalizedStringKey? = nil
    /// The + is what to press now.
    let lit: Bool
    let t: Double

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            PaneTitle(title: title)
            VStack(spacing: 0) {
                row(nil)
                Divider()
                row(nil)
                if added > 0 {
                    Divider()
                    row("Jarvis").frame(height: 28 * added).clipped().opacity(added).background(Onb.accent.opacity(0.16 * glow))
                }
                plusMinus(lit ? 0.5 + 0.5 * sin(t * 6) : 0)
            }
            .background(RoundedRectangle(cornerRadius: 7).fill(Color.black.opacity(0.04)))
            .padding(.top, 4)
            if let lower {
                Text(lower).font(.system(size: 10, weight: .semibold)).foregroundStyle(.black.opacity(0.4)).lineLimit(1).frame(height: 16).padding(.top, 9)
                plusMinus(0).opacity(0.5).background(RoundedRectangle(cornerRadius: 7).fill(Color.black.opacity(0.03))).padding(.top, 3)
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 6)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }

    private func row(_ name: String?) -> some View {
        HStack(spacing: 8) {
            if let name {
                BrandBadge(size: 18)
                VStack(alignment: .leading, spacing: 0) {
                    Text(verbatim: name).font(.system(size: 11, weight: .semibold)).foregroundStyle(.black.opacity(0.85))
                    if !switches { Text("Control your entire Mac and all apps").font(.system(size: 8)).foregroundStyle(.black.opacity(0.55)).lineLimit(1) }
                }
            } else {
                RoundedRectangle(cornerRadius: 5).fill(Color(hex: 0x9aa4b5)).frame(width: 17, height: 17)
                Capsule().fill(Color.black.opacity(0.12)).frame(width: 76, height: 7)
            }
            Spacer()
            if switches { DemoSwitch(on: 1).scaleEffect(0.86) }
            else { Image(systemName: "info.circle").font(.system(size: 13)).foregroundStyle(.black.opacity(0.45)) }
        }
        .padding(.horizontal, 8)
        .frame(height: 28)
    }

    private func plusMinus(_ lit: Double) -> some View {
        HStack(spacing: 9) {
            Image(systemName: "plus").foregroundStyle(lit > 0 ? Onb.accent : .black.opacity(0.6))
                .background(Circle().fill(Onb.accent.opacity(0.28 * lit)).frame(width: 20, height: 20))
            Image(systemName: "minus").foregroundStyle(.black.opacity(0.35))
            Spacer()
        }
        .font(.system(size: 10, weight: .bold)).padding(.horizontal, 8).frame(height: 21)
        .background(Color.black.opacity(0.03))
    }
}
