// Onboarding page 3 for an AI the user has: one button starts it out of sight (Assistant). When its program is not on this Mac or is
// signed out, Terminal opens with the maker's own installer and sign-in; the user signs in there and this page follows whether
// the session is attached. Back (top left) returns to the choice.
import SwiftUI

@MainActor
final class OnboardingAssistantModel: ObservableObject {
    @Published var connected = false
    @Published var waiting = false
    @Published var error: String?

    /// Reads the service's state every two seconds while the page shows.
    func follow(_ a: Assistant) async {
        let url = URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)/health")!
        while !Task.isCancelled {
            if let (data, _) = try? await URLSession.shared.data(from: url),
               let h = try? JSONDecoder().decode(ServiceHealth.self, from: data) {
                connected = a.attached(h.decider)
                if connected { waiting = false }
            }
            try? await Task.sleep(for: .seconds(2))
        }
    }

    func start(_ a: Assistant) {
        waiting = true
        Task {
            error = await a.start()
            if error != nil { waiting = false }
        }
    }
}

struct AssistantPage: View {
    let assistant: Assistant
    var next: () -> Void
    /// Switches to a model on this Mac.
    var useLocalModel: () -> Void
    @StateObject private var model = OnboardingAssistantModel()
    private var name: String { assistant.title }

    var body: some View {
        OnbPage(title: String(ui: "Connect \(name)"), subtitle: String(ui: "You sign in yourself, once, with the plan you already have. Jarvis never sees that sign-in.")) {
            HStack(alignment: .center, spacing: 24) {
                OnbCard(padding: 24) { status }.frame(width: 400)
                VStack(alignment: .leading, spacing: 20) {
                    BenefitRow(symbol: "bolt", title: String(ui: "Simple tasks happen at once"),
                               detail: String(ui: "Opening apps, quick sums and many settings need no thinking."))
                    BenefitRow(symbol: "sparkles", title: String(ui: "\(name) does the rest"),
                               detail: String(ui: "It runs out of sight, always ready. Its own window never has to be open."))
                    BenefitRow(symbol: "mic", title: String(ui: "Voice stays on this Mac"),
                               detail: String(ui: "Your speech becomes text here, and the answers are spoken here too."))
                }
            }
        } footer: {
            if !model.connected {
                SecondaryLink(title: String(ui: "Use a model on this Mac instead"), fill: false, action: useLocalModel).fixedSize()
                SecondaryLink(title: String(ui: "Do this later"), fill: false, action: next).fixedSize()
            }
            Spacer()
            if model.connected { OnbPrimaryButton(title: String(ui: "Continue"), action: next) }
            else {
                OnbPrimaryButton(title: model.waiting ? String(ui: "Waiting for you to sign in…") : String(ui: "Connect \(name)")) { model.start(assistant) }
                    .disabled(model.waiting)
            }
        }
        .task { await model.follow(assistant) }
    }

    private var status: some View {
        VStack(alignment: .leading, spacing: 14) {
            AssistantTile(assistant: assistant)
            if model.connected {
                Label(String(ui: "\(name) is connected"), systemImage: "checkmark.circle.fill").font(.system(size: 18, weight: .semibold)).foregroundStyle(OnbStatus.green)
                line(String(ui: "It runs out of sight. Click Continue to go on."))
            } else if model.waiting {
                Text(String(ui: "Sign in to \(name)")).font(.system(size: 18, weight: .semibold))
                line(String(ui: "Sign in in the Terminal window that opened. This page updates by itself."))
                ActionPill(title: String(ui: "Cancel"), accent: false) { model.waiting = false }
            } else {
                Text(String(ui: "Press Connect \(name)")).font(.system(size: 18, weight: .semibold))
                line(assistant.binary != nil ? String(ui: "The first time, a Terminal window opens so you can sign in.")
                    : String(ui: "A Terminal window opens, gets \(assistant.program) from its maker and asks you to sign in. It takes about a minute."))
            }
            if let error = model.error { Text(error).font(.system(size: 13)).foregroundStyle(.red).fixedSize(horizontal: false, vertical: true) }
        }
        .foregroundStyle(.white)
    }

    private func line(_ text: String) -> some View {
        Text(text).font(.system(size: 13)).foregroundStyle(Onb.secondary).fixedSize(horizontal: false, vertical: true)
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
