// Which permission's demo plays. It starts with the first one still to allow and goes on to the next at the end of each loop,
// until someone presses a row: then that one stays.
import SwiftUI

@MainActor
final class PermissionTour: ObservableObject {
    @Published private(set) var shown: Permission
    @Published private(set) var start = Date()
    /// Counts presses, so that each one can show.
    @Published private(set) var presses = 0
    private var chosen = false

    init() {
        let all = CommandLine.arguments, asked = all.firstIndex(of: "--permission").flatMap { $0 + 1 < all.count ? Permission(rawValue: all[$0 + 1]) : nil }
        shown = asked ?? Permission.allCases.first { !$0.granted } ?? .screen
        chosen = asked != nil
    }

    func show(_ p: Permission) { chosen = true; presses += 1; withAnimation(.spring(duration: 0.35, bounce: 0.2)) { play(p) } }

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

/// A row that plays its demo when pressed: it lights under the pointer, gives a little when pressed, flashes, and stays marked
/// with a line along its foot that fills as the demo plays. `info` is a real button (a tap gesture here never arrived); `side`
/// holds what has its own press.
struct PermissionPick<Info: View, Side: View>: View {
    @ObservedObject var tour: PermissionTour
    let permission: Permission
    /// How far the light reaches past the row's own content.
    var reach: EdgeInsets = .init()
    @ViewBuilder var info: Info
    @ViewBuilder var side: Side
    @State private var over = false
    @State private var down = false
    @Environment(\.accessibilityReduceMotion) private var still
    private var on: Bool { tour.shown == permission }

    var body: some View {
        HStack(spacing: 0) {
            Button { tour.show(permission) } label: {
                HStack(spacing: 0) { info; Spacer(minLength: 8) }.contentShape(Rectangle())
            }
            .buttonStyle(PressReport(down: $down))
            side
        }
            .scaleEffect(down && !still ? 0.975 : 1)
            .background {
                ZStack(alignment: .bottomLeading) {
                    Rectangle().fill(Onb.accent.opacity(on ? 0.2 : 0))
                    Rectangle().fill(Color.white.opacity(down ? 0.12 : over && !on ? 0.06 : 0))
                    if on {
                        Rectangle().fill(Color.white).phaseAnimator([0, 1, 0], trigger: tour.presses) { v, x in v.opacity(0.16 * x) } animation: { $0 == 1 ? .easeOut(duration: 0.08) : .easeOut(duration: 0.4) }
                        Rectangle().fill(Onb.accent).frame(width: 3)
                        progress
                    }
                }
                .padding(.init(top: -reach.top, leading: -reach.leading, bottom: -reach.bottom, trailing: -reach.trailing))
            }
            .contentShape(Rectangle())
            .onHover { over = $0 }
            .animation(.spring(duration: 0.25, bounce: 0.3), value: down)
            .animation(.easeOut(duration: 0.15), value: over)
            .help("Show how")
    }

    private var progress: some View {
        let seconds = PermissionScript.of(permission).period / PermissionScript.speed
        return TimelineView(.animation(minimumInterval: 1 / 30)) { ctx in
            Rectangle().fill(Onb.accent).frame(height: 2)
                .scaleEffect(x: loopTime(ctx.date, since: tour.start, period: seconds) / seconds, anchor: .leading)
        }
        .frame(height: 2)
    }
}

/// Draws nothing of its own: the whole row shows the press.
private struct PressReport: ButtonStyle {
    @Binding var down: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.onChange(of: configuration.isPressed) { _, now in down = now }
    }
}

/// Why the red warning is no cause for alarm, in what is true of Jarvis (src/rules/judge.js keeps it out of password windows).
struct PermissionPromise: View {
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "checkmark.shield.fill").font(.system(size: 18)).foregroundStyle(OnbStatus.green)
            VStack(alignment: .leading, spacing: 2) {
                Text("The red warning is normal").font(.system(size: 13, weight: .semibold))
                Text("Your Mac shows it for every app that can do this much. Jarvis never reads or types your passwords. During a task, it shows the app it is working in to the AI you chose. You can switch all of this off at any time in System Settings.")
                    .font(.system(size: 11.5)).opacity(0.7).lineSpacing(1.5).fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
