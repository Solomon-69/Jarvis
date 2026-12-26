// Onboarding page 3 for an AI the user has: one button connects it, out of sight but for the sign-in in the browser (AssistantLink). Each step is
// shown as it goes (AssistantSteps). Back (top left) returns to the choice.
import SwiftUI

struct AssistantPage: View {
    let assistant: Assistant
    var next: () -> Void
    /// Switches to a model on this Mac.
    var useLocalModel: () -> Void
    @ObservedObject private var link: AssistantLink
    private var name: String { assistant.title }

    init(assistant: Assistant, next: @escaping () -> Void, useLocalModel: @escaping () -> Void) {
        (self.assistant, self.next, self.useLocalModel) = (assistant, next, useLocalModel)
        link = .of(assistant)
    }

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
            if link.state != .connected {
                SecondaryLink(title: String(ui: "Use a model on this Mac instead"), fill: false) { link.cancel(); useLocalModel() }.fixedSize()
                SecondaryLink(title: String(ui: "Do this later"), fill: false) { link.cancel(); next() }.fixedSize()
            }
            Spacer()
            if link.state == .connected { OnbPrimaryButton(title: String(ui: "Continue"), action: next) }
            else if link.isBusy { OnbPrimaryButton(title: String(ui: "Cancel"), arrow: false) { link.cancel() } }
            else { OnbPrimaryButton(title: link.trouble == nil ? String(ui: "Connect \(name)") : String(ui: "Try again"), arrow: link.trouble == nil) { link.connect() } }
        }
    }

    private var status: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                AssistantTile(assistant: assistant)
                Text(link.state == .connected ? String(ui: "\(name) is ready") : assistant.account).font(.system(size: 14, weight: .semibold)).fixedSize(horizontal: false, vertical: true)
            }
            AssistantSteps(link: link)
            if link.state == .idle {
                Text(assistant.binary != nil ? String(ui: "It takes a few seconds when you are signed in already.") : String(ui: "It takes about a minute. You sign in in your browser, on \(assistant.maker)'s own page."))
                    .font(.system(size: 13)).foregroundStyle(Onb.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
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
