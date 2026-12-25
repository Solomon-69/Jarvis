// Onboarding page 1: what Jarvis does, beside a 12-second product demo in three parts. A task is
// said to the command bar; the pointer turns blue, goes to the list in front and adds the items one by one; the bar says
// when it is done. The feature rows follow the demo.
import SwiftUI

enum WelcomeScene: Int, CaseIterable, Identifiable {
    case ask, works, stop
    static let length = 4.0
    static let period = 12.0
    var id: Int { rawValue }
    var start: Double { Double(rawValue) * Self.length }
    static func at(_ t: Double) -> WelcomeScene { WelcomeScene(rawValue: min(2, Int(t / length))) ?? .ask }
    func progress(_ t: Double) -> Double { min(1, max(0, (t - start) / Self.length)) }

    var symbol: String {
        switch self {
        case .ask: return "waveform"
        case .works: return "cursorarrow.motionlines"
        case .stop: return "hand.raised"
        }
    }

    var title: String {
        switch self {
        case .ask: return String(ui: "Say “Hey Jarvis” and what you want, or type it")
        case .works: return String(ui: "It takes the pointer and does it in front of you")
        case .stop: return String(ui: "Say “stop” or move the mouse to take over")
        }
    }
}

struct WelcomePage: View {
    var next: () -> Void
    @State private var start = Date()

    var body: some View {
        TimelineView(.animation) { ctx in
            let t = loopTime(ctx.date, since: start, period: WelcomeScene.period)
            OnbPage(title: String(ui: "Hand it the busywork"), subtitle: String(ui: "Say what you want done. Jarvis does it on your Mac while you watch.")) {
                HStack(alignment: .center, spacing: 30) {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(WelcomeScene.allCases) { scene in
                            FeatureRow(title: scene.title, active: WelcomeScene.at(t) == scene) {
                                Image(systemName: scene.symbol).font(.system(size: 23, weight: .medium))
                            } action: {
                                start = Date().addingTimeInterval(-scene.start)
                            }
                        }
                    }
                    .frame(width: 350)
                    WelcomeDemo(t: t)
                }
            } footer: {
                TrialPill(title: String(ui: "No account · voice stays on this Mac"), symbol: "lock.fill")
                Spacer()
                OnbPrimaryButton(title: String(ui: "Get started"), action: next)
            }
        }
    }
}

/// The demo itself, drawn as a pure function of the loop time `t` (0…12 s).
struct WelcomeDemo: View {
    let t: Double
    static let size = CGSize(width: 480, height: 340)
    static let list = CGRect(x: 40, y: 72, width: 270, height: 240)
    static let notes = CGRect(x: 236, y: 98, width: 224, height: 190)
    static let newItem = CGPoint(x: 78, y: 290)
    static func row(_ i: Int) -> CGPoint { CGPoint(x: 150, y: 123 + 30 * CGFloat(i)) }
    /// When each added item appears (the agent clicked New item just before).
    static let adds: [Double] = [4.3, 5.8, 8.5]
    static let clicks = adds.map { ($0 - 0.1, newItem) }

    private var items: [String] {
        [String(ui: "Bread"), String(ui: "Eggs"), String(ui: "Oat milk"),
         String(ui: "Lemons"), String(ui: "Basil")]
    }
    private var task: String { String(ui: "Add oat milk, lemons and basil to my groceries") }
    private var reset: Double { 1 - ramp(t, 11.3, 11.8) }

    var body: some View {
        DemoStage(size: Self.size) {
            DemoWindow(title: String(ui: "Notes"), frame: Self.notes) {
                SkeletonLines(widths: [150, 176, 118]).padding(.leading, 90).padding(.top, 14)
            }
            .opacity(0.75)
            DemoWindow(title: String(ui: "Groceries"), frame: Self.list) { listContent }
            commandBar
            ClickRipple(t: t, clicks: Self.clicks)
            DemoPointer(kind: .agent, at: agentPointer)
                .opacity(ramp(t, 0.1, 0.4) * (1 - ramp(t, 11.3, 11.8)))
        }
    }

    private var listContent: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(0..<items.count, id: \.self) { i in
                let shown = i < 2 ? 1 : ramp(t, Self.adds[i - 2], Self.adds[i - 2] + 0.25) * reset
                let typed = i < 2 ? 1 : ramp(t, Self.adds[i - 2] + 0.1, Self.adds[i - 2] + 0.7)
                HStack(spacing: 8) {
                    Circle().strokeBorder(Color.black.opacity(0.3), lineWidth: 1.2).frame(width: 14, height: 14)
                    Text(String(items[i].prefix(Int((Double(items[i].count) * typed).rounded()))))
                        .font(.system(size: 13)).foregroundStyle(.black.opacity(0.85))
                    Spacer()
                }
                .frame(height: 30)
                .opacity(shown)
                .offset(y: (1 - shown) * 6)
            }
            Spacer(minLength: 0)
            HStack(spacing: 5) {
                Image(systemName: "plus").font(.system(size: 11, weight: .bold))
                Text("New item").font(.system(size: 12, weight: .medium))
            }
            .foregroundStyle(Onb.accent)
            .frame(height: 28)
        }
        .padding(.horizontal, 12)
        .padding(.top, 8)
        .padding(.bottom, 8)
    }

    @ViewBuilder private var commandBar: some View {
        let shown = ramp(t, 0.1, 0.5) * (1 - ramp(t, 3.0, 3.3))
        let typed = Int((Double(task.count) * ramp(t, 0.6, 2.8)).rounded())
        DemoBar(text: typed == 0 ? String(ui: "Ask Jarvis…") : String(task.prefix(typed)), placeholder: typed == 0)
            .scaleEffect(0.9 + 0.1 * shown)
            .opacity(shown)
            .position(x: Self.size.width / 2, y: 38)
        let status = ramp(t, 3.1, 3.4) * (1 - ramp(t, 11.2, 11.6))
        let done = t >= 10
        HStack(spacing: 8) {
            if done {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(OnbStatus.green)
            } else {
                Circle().fill(Onb.ember).frame(width: 7, height: 7).opacity(0.5 + 0.5 * sin(t * 6))
            }
            Text(done ? String(ui: "Done · 3 items added") : String(ui: "Adding to Groceries…"))
        }
        .font(.system(size: 12, weight: .semibold))
        .foregroundStyle(.white)
        .padding(.horizontal, 14)
        .frame(height: 30)
        .background(Capsule().fill(Color(white: 0.13, opacity: 0.92)))
        .overlay(Capsule().strokeBorder(Color.white.opacity(0.16)))
        .environment(\.colorScheme, .dark)
        .opacity(status)
        .position(x: Self.size.width / 2, y: 38)
    }

    private var agentPointer: CGPoint {
        let n = Self.newItem
        return track(t, [(3.2, CGPoint(x: 380, y: 236)), (4.1, n), (4.4, n), (5.0, Self.row(2)), (5.6, n), (5.9, n),
                         (6.5, Self.row(3)), (8.2, n), (8.6, n), (9.3, Self.row(4)), (11, Self.row(4))])
    }
}
