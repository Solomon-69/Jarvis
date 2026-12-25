// Onboarding page 3: the macOS approvals with live status and a Grant action each, beside a demo of what macOS shows for the
// chosen one. Continue unlocks once what is needed is granted; Set up later moves on anyway.
import SwiftUI

struct PermissionsPage: View {
    @ObservedObject var status: PermissionStatus
    var next: () -> Void
    @StateObject private var tour = PermissionTour()
    /// As large as the page allows: it is the instruction people follow.
    private static let demoScale = 1.1

    var body: some View {
        OnbPage(title: String(ui: "Give Jarvis a hand"), subtitle: String(ui: "Allow these once, and it can do what you ask without asking again.")) {
            VStack(spacing: 18) {
            HStack(alignment: .center, spacing: 28) {
                PermissionTourView(tour: tour, status: status)
                .scaleEffect(Self.demoScale)
                .frame(width: PermissionDemo.size.width * Self.demoScale, height: PermissionDemo.size.height * Self.demoScale)
                VStack(alignment: .leading, spacing: 12) {
                    VStack(spacing: 0) {
                        ForEach(Array(Permission.allCases.enumerated()), id: \.element) { i, p in
                            if i > 0 { Divider().overlay(Color.white.opacity(0.08)) }
                            PermissionRow(permission: p, granted: status.granted[p] == true, tour: tour)
                        }
                    }
                    .frame(height: PermissionDemo.size.height * Self.demoScale) // level with the drawing
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                    .background(RoundedRectangle(cornerRadius: 18).fill(Color.white.opacity(0.07)))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.white.opacity(0.1)))
                }
            }
                PermissionPromise()
            }
            // The drawing and the list are one height; the pair sits nearer the title than Continue.
            .padding(.top, 4).padding(.bottom, 36)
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
    @ObservedObject var tour: PermissionTour
    private var playing: Bool { tour.shown == permission }

    var body: some View {
        PermissionPick(tour: tour, permission: permission) {
            HStack(spacing: 14) {
            Image(systemName: permission.symbol)
                .font(.system(size: 17, weight: .semibold))
                .frame(width: 38, height: 38)
                .background(RoundedRectangle(cornerRadius: 10).fill(playing ? Onb.accent : Color.white.opacity(0.1)))
                .symbolEffect(.bounce, value: playing)
            VStack(alignment: .leading, spacing: 2) {
                Text(permission.title).font(.system(size: 15, weight: .semibold))
                Text(permission.detail).font(.system(size: 11)).foregroundStyle(Onb.secondary)
                    .multilineTextAlignment(.leading).lineLimit(3).fixedSize(horizontal: false, vertical: true)
            }
            }
            .padding(.leading, 16).padding(.vertical, 7).frame(maxHeight: .infinity)
        } side: {
            Group {
            if granted {
                Label("Granted", systemImage: "checkmark.circle.fill")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(OnbStatus.green)
            } else {
                Button { tour.show(permission); permission.request() } label: {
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
            .padding(.trailing, 16)
        }
        .frame(maxHeight: .infinity)
    }
}
