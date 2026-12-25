// Onboarding page 3 for the Convenient edition (OnboardingEdition): the user's own Claude Code decides the tasks. One
// button starts it out of sight (ClaudeSession); the user signs in to Claude themselves in Terminal; this page follows whether a
// session is attached. "Use a model on this Mac" switches to the other edition (OnboardingGeek); Back (top left)
// returns to the choice.
import SwiftUI

@MainActor
final class OnboardingClaudeModel: ObservableObject {
    @Published var connected = false
    @Published var waiting = false
    @Published var error: String?
    let installed = ClaudeSession.binary != nil

    /// Reads the service's state every two seconds while the page shows.
    func follow() async {
        let url = URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)/health")!
        while !Task.isCancelled {
            if let (data, _) = try? await URLSession.shared.data(from: url),
               let h = try? JSONDecoder().decode(ServiceHealth.self, from: data) {
                connected = ClaudeSession.attached(h.decider)
                if connected { waiting = false }
            }
            try? await Task.sleep(for: .seconds(2))
        }
    }

    func start() {
        waiting = true
        Task {
            error = await ClaudeSession.start()
            if error != nil { waiting = false }
        }
    }
}

struct ClaudePage: View {
    var next: () -> Void
    /// Switches to the other edition: a model on this Mac.
    var useLocalModel: () -> Void
    @StateObject private var model = OnboardingClaudeModel()
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var contrast

    var body: some View {
        HStack(alignment: .center, spacing: 48) {
            benefits.frame(width: 440, height: 420)
            VStack(alignment: .leading, spacing: 0) {
                OnbColumnHeader(title: String(ui: "Connect your Claude"),
                                subtitle: String(ui: "Claude reads the screen and plans each step. You sign in to Claude yourself, with the plan you already have."))
                OnbCard { statusBody }.padding(.top, 22)
                Spacer(minLength: 16)
                footer
            }
            .frame(width: 450)
        }
        .padding(.top, 64)
        .padding(.horizontal, 48)
        .padding(.bottom, 28)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .task { await model.follow() }
    }

    private var benefits: some View {
        VStack(alignment: .leading, spacing: 18) {
            TrialPill(title: String(ui: "Nothing to buy here"))
            BenefitRow(symbol: "bolt", title: String(ui: "Simple tasks need no model"),
                       detail: String(ui: "Opening apps, quick sums and many settings happen at once, with or without Claude."))
            BenefitRow(symbol: "sparkles", title: String(ui: "Your own Claude for the rest"),
                       detail: String(ui: "It runs out of sight, always ready. Cielito never sees or stores your Claude sign-in."))
            BenefitRow(symbol: "mic", title: String(ui: "Voice stays on this Mac"),
                       detail: String(ui: "Your speech becomes text here, and answers use the Mac's own voices."))
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 18)
            .fill(Onb.surfaceFill(0.12, reduceTransparency: reduceTransparency, highContrast: contrast == .increased)))
    }

    @ViewBuilder private var statusBody: some View {
        VStack(alignment: .leading, spacing: 10) {
            if model.connected {
                Label(String(ui: "Claude is connected"), systemImage: "checkmark.circle.fill").font(.system(size: 15, weight: .semibold))
                Text("Ready").font(.system(size: 13)).foregroundStyle(OnbStatus.green)
                line(String(ui: "It runs out of sight. Click Continue to go on."))
            } else if model.waiting {
                Text("Sign in to Claude").font(.system(size: 15, weight: .semibold))
                line(String(ui: "Sign in in the Terminal window that opened. This page updates by itself."))
                ActionPill(title: String(ui: "Cancel"), accent: false) { model.waiting = false }
            } else if model.installed {
                Text("Claude is not started yet").font(.system(size: 15, weight: .semibold))
                line(String(ui: "Press Start Claude. The first time, a Terminal window opens so you can sign in to Claude."))
            } else {
                Text("Claude Code is not installed on this Mac yet.").font(.system(size: 15, weight: .semibold))
                line(String(ui: "Install it from Claude's website, then come back here. Or use a free model on this Mac."))
                ActionPill(title: String(ui: "Get Claude Code")) { NSWorkspace.shared.open(ClaudeSession.website) }
            }
            if let error = model.error {
                Text(error).font(.system(size: 12)).foregroundStyle(Onb.accent).fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func line(_ text: String) -> some View {
        Text(text).font(.system(size: 12)).foregroundStyle(Onb.secondary).fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private var footer: some View {
        if model.connected {
            OnbPrimaryButton(title: String(ui: "Continue"), wide: true, action: next)
        } else {
            OnbPrimaryButton(title: model.waiting ? String(ui: "Waiting for Claude…") : String(ui: "Start Claude"), wide: true, action: model.start)
                .disabled(model.waiting || !model.installed)
            HStack(spacing: 18) {
                SecondaryLink(title: String(ui: "Use a model on this Mac instead"), action: useLocalModel)
                SecondaryLink(title: String(ui: "Do this later"), action: next)
            }
            .padding(.top, 4)
        }
    }
}

/// One benefit: a symbol tile, its title and a line of detail.
struct BenefitRow: View {
    let symbol: String
    let title: String
    let detail: String

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: symbol).font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: 11).fill(Color.white.opacity(0.1)))
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                Text(detail).font(.system(size: 12)).foregroundStyle(Onb.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
