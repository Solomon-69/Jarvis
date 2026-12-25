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

    func show(_ p: Permission) { chosen = true; play(p) }

    /// Called when a loop ends.
    func ended(granted: [Permission: Bool]) {
        guard !chosen || granted[shown] == true else { return }
        let all = Permission.allCases, at = all.firstIndex(of: shown) ?? 0
        let order = (1...all.count).map { all[(at + $0) % all.count] }
        chosen = false
        play(order.first { granted[$0] != true } ?? order[0])
    }

    private func play(_ p: Permission) { shown = p; start = Date() }
}

struct PermissionTourView: View {
    @ObservedObject var tour: PermissionTour
    @ObservedObject var status: PermissionStatus

    var body: some View {
        let period = PermissionScript.of(tour.shown).period
        TimelineView(.animation) { ctx in
            PermissionDemo(t: loopTime(ctx.date, since: tour.start, period: period), permission: tour.shown)
        }
        .id(tour.shown)
        .transition(.opacity)
        .animation(.easeOut(duration: 0.25), value: tour.shown)
        .task(id: tour.start) {
            try? await Task.sleep(for: .seconds(period))
            if !Task.isCancelled { tour.ended(granted: status.granted) }
        }
    }
}
