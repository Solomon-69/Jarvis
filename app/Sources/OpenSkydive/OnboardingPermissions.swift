// Onboarding page 3: the macOS approvals with live status and a Grant action each, beside a demo
// of the part people get stuck on: dragging Jarvis from the helper panel into a System Settings
// list and switching it on. Continue unlocks once everything is granted; Set up later moves on anyway.
import SwiftUI

struct PermissionsPage: View {
    @ObservedObject var status: PermissionStatus
    var next: () -> Void
    @State private var start = Date()
    /// As large as the page allows: it is the instruction people follow.
    private static let demoScale = 1.06

    var body: some View {
        OnbPage(title: String(ui: "Give Jarvis a hand"), subtitle: String(ui: "Allow these once, and it can do what you ask without asking again.")) {
            HStack(alignment: .center, spacing: 28) {
                TimelineView(.animation) { ctx in
                    PermissionDemo(t: loopTime(ctx.date, since: start, period: PermissionDemo.period))
                }
                .scaleEffect(Self.demoScale)
                .frame(width: PermissionDemo.size.width * Self.demoScale, height: PermissionDemo.size.height * Self.demoScale)
                // Where the lists take drops, the strip under the drawn window is not only a picture: Jarvis can be dragged from it.
                .overlay(alignment: .topLeading) {
                    let strip = PermissionDemo.panel
                    if Permission.listTakesDrops { AppDragSource().frame(width: strip.width * Self.demoScale, height: strip.height * Self.demoScale)
                        .offset(x: strip.minX * Self.demoScale, y: strip.minY * Self.demoScale)
                        .help("Drag into the list in System Settings") }
                }
                VStack(alignment: .leading, spacing: 12) {
                    VStack(spacing: 0) {
                        ForEach(Array(Permission.allCases.enumerated()), id: \.element) { i, p in
                            if i > 0 { Divider().overlay(Color.white.opacity(0.08)) }
                            PermissionRow(permission: p, granted: status.granted[p] == true)
                        }
                    }
                    .background(RoundedRectangle(cornerRadius: 18).fill(Color.white.opacity(0.07)))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.white.opacity(0.1)))
                }
            }
            // Clear of the subtitle above and Continue below: the list is the tallest thing on the page.
            .padding(.vertical, 16)
        } footer: {
            SecondaryLink(title: String(ui: "Set up later"), fill: false, action: next).fixedSize()
            Spacer()
            OnbPrimaryButton(title: String(ui: "Continue"), action: next).disabled(!status.requiredGranted)
        }
    }
}

/// One approval: its symbol, name and purpose, and Grant access or a granted check.
struct PermissionRow: View {
    let permission: Permission
    let granted: Bool

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: permission.symbol)
                .font(.system(size: 17, weight: .semibold))
                .frame(width: 38, height: 38)
                .background(RoundedRectangle(cornerRadius: 10).fill(Color.white.opacity(0.1)))
            VStack(alignment: .leading, spacing: 2) {
                Text(permission.title).font(.system(size: 15, weight: .semibold))
                Text(permission.detail).font(.system(size: 11)).foregroundStyle(Onb.secondary)
                    .lineLimit(3).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            if granted {
                Label("Granted", systemImage: "checkmark.circle.fill")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(OnbStatus.green)
            } else {
                Button { permission.request() } label: {
                    HStack(spacing: 5) {
                        Text("Grant access")
                        Image(systemName: "arrow.up.right")
                    }
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 12)
                    .frame(height: 30)
                    .background(Capsule().fill(Onb.accent))
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 7)
    }
}

/// The app as a tile to drag, on the panel under System Settings; dropping it on a privacy list adds the app (AppDragSource).
struct AppTile: View {
    var body: some View {
        HStack(spacing: 10) {
            BrandBadge(size: 38)
            Text(verbatim: "Jarvis").font(.system(size: 15, weight: .semibold))
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(RoundedRectangle(cornerRadius: 12).fill(Color.accentColor.opacity(0.28)))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.accentColor, lineWidth: 1.5))
        .overlay { if Permission.listTakesDrops { AppDragSource().help("Drag into the list in System Settings") } }
        .fixedSize()
    }
}
