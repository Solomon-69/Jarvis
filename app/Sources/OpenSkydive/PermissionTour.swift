// Which permission's demo plays. It starts with the first one still to allow and goes on to the next at the end of each loop,
// until someone presses a row: then that one stays.
import SwiftUI

@MainActor
final class PermissionTour: ObservableObject {
    @Published private(set) var shown: Permission
    @Published private(set) var start = Date()
    private var chosen = false

    init() {
        let all = CommandLine.arguments, asked = all.firstIndex(of: "--permission").flatMap { $0 + 1 < all.count ? Permission(rawValue: all[$0 + 1]) : nil }
        shown = asked ?? Permission.allCases.first { !$0.granted } ?? .screen
        chosen = asked != nil
    }

    func show(_ p: Permission) { chosen = true; withAnimation(.spring(duration: 0.35, bounce: 0.2)) { play(p) } }

    /// Called when a loop ends.
    func ended(granted: [Permission: Bool]) {
        guard !chosen || granted[shown] == true else { return }
        let all = Permission.allCases, at = all.firstIndex(of: shown) ?? 0
        let order = (1...all.count).map { all[(at + $0) % all.count] }
        chosen = false
        withAnimation(.easeInOut(duration: 0.35)) { play(order.first { granted[$0] != true } ?? order[0]) }
    }

    private func play(_ p: Permission) { shown = p; start = Date() }
}

struct PermissionTourView: View {
    @ObservedObject var tour: PermissionTour
    @ObservedObject var status: PermissionStatus

    var body: some View {
        let period = PermissionScript.of(tour.shown).period, seconds = period / PermissionScript.speed
        ZStack {
            TimelineView(.animation) { ctx in
                PermissionDemo(t: loopTime(ctx.date, since: tour.start, period: seconds) * PermissionScript.speed, permission: tour.shown)
            }
            .id(tour.start)
            .transition(.asymmetric(insertion: .scale(scale: 0.96).combined(with: .opacity), removal: .opacity))
        }
        .task(id: tour.start) {
            try? await Task.sleep(for: .seconds(seconds))
            if !Task.isCancelled { tour.ended(granted: status.granted) }
        }
    }
}

/// A row that plays its demo when pressed. Only its logo shows it: blue while the demo plays (founder 2026-12-25). `info` is a real
/// button (a tap gesture here never arrived); `side` holds what has its own press.
struct PermissionPick<Info: View, Side: View>: View {
    @ObservedObject var tour: PermissionTour
    let permission: Permission
    /// The logo's size, and the room round the logo and words that also takes the press.
    var logo: CGFloat = 38
    var room: EdgeInsets = .init()
    @ViewBuilder var info: Info
    @ViewBuilder var side: Side

    var body: some View {
        HStack(spacing: 0) {
            Button { tour.show(permission) } label: { info }
                .buttonStyle(PermissionPress(permission: permission, playing: tour.shown == permission, logo: logo, room: room))
                .help("Show how")
            side
        }
    }
}

/// The logo and the words; the logo gives a little under a press.
private struct PermissionPress: ButtonStyle {
    let permission: Permission
    let playing: Bool
    let logo: CGFloat
    let room: EdgeInsets

    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: logo * 0.36) {
            Image(systemName: permission.symbol)
                .font(.system(size: logo * 0.45, weight: .semibold))
                .foregroundStyle(playing ? Color.white : .primary)
                .frame(width: logo, height: logo)
                .background(RoundedRectangle(cornerRadius: logo * 0.26).fill(playing ? Onb.accent : Color.primary.opacity(0.1)))
                .scaleEffect(configuration.isPressed ? 0.88 : 1)
                .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
            configuration.label
            Spacer(minLength: 8)
        }
        .padding(room)
        .frame(maxHeight: .infinity)
        .contentShape(Rectangle())
    }
}

/// Why the red warning is no cause for alarm, in what is true of Jarvis (src/rules/judge.js keeps it out of password windows).
/// The shield sits in the same tile as the logos of the rows, and lines up with them.
struct PermissionPromise: View {
    var logo: CGFloat = 38

    var body: some View {
        HStack(alignment: .center, spacing: logo * 0.36) {
            Image(systemName: "checkmark.shield.fill")
                .font(.system(size: logo * 0.47, weight: .semibold))
                .foregroundStyle(OnbStatus.green)
                .frame(width: logo, height: logo)
                .background(RoundedRectangle(cornerRadius: logo * 0.26).fill(OnbStatus.green.opacity(0.16)))
            VStack(alignment: .leading, spacing: 2) {
                Text("The red warning is normal").font(.system(size: logo > 30 ? 15 : 13, weight: .semibold))
                Text("Your Mac shows it for every app that can do this much. Jarvis never reads or types your passwords. During a task, it shows the app it is working in to the AI you chose. You can switch all of this off at any time in System Settings.")
                    .font(.system(size: 11.5)).foregroundStyle(.secondary).lineSpacing(1.5).fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
