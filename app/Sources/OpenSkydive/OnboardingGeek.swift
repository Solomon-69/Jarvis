// Onboarding page 3 for the local edition: a free model that runs on this Mac, what it needs and where to set it up
// (Settings › Model, opened over onboarding). Back (top left) returns to the choice.
import SwiftUI

struct GeekPage: View {
    var next: () -> Void
    var openModelSettings: () -> Void
    static let lmStudio = URL(string: "https://lmstudio.ai")!

    var body: some View {
        HStack(alignment: .center, spacing: 48) {
            needs.frame(width: 440, height: 440)
            VStack(alignment: .leading, spacing: 0) {
                OnbColumnHeader(title: String(ui: "Run a model on this Mac"),
                                subtitle: String(ui: "The model runs on this computer. It is free, private and works without internet."))
                OnbCard {
                    VStack(alignment: .leading, spacing: 14) {
                        GeekStep(number: 1, title: String(ui: "Get LM Studio"),
                                 detail: String(ui: "A free app that runs models on this Mac. Ollama works too."))
                        GeekStep(number: 2, title: String(ui: "Download the model"),
                                 detail: String(ui: "Open Model settings and press Set up on a card: it shows each step."))
                        GeekStep(number: 3, title: String(ui: "Press Use"),
                                 detail: String(ui: "Open Skydive switches to it at once. You can change it there any time."))
                        HStack(spacing: 10) {
                            ActionPill(title: String(ui: "Open Model settings"), action: openModelSettings)
                            ActionPill(title: String(ui: "Get LM Studio"), accent: false) { NSWorkspace.shared.open(Self.lmStudio) }
                        }
                        .padding(.top, 2)
                    }
                }
                .padding(.top, 20)
                Spacer(minLength: 14)
                OnbPrimaryButton(title: String(ui: "Continue"), wide: true, action: next)
            }
            .frame(width: 450)
        }
        .padding(.top, 64)
        .padding(.horizontal, 48)
        .padding(.bottom, 28)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var needs: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 8) {
                Text("What you need").font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
                EditionTag(title: Edition.geek.title)
            }
            BenefitRow(symbol: "eye", title: String(ui: "A model that can see the screen"),
                       detail: String(ui: "It reads screenshots to find what to click. The cards in Settings pick one for you."))
            BenefitRow(symbol: "internaldrive", title: String(ui: "About 6 GB of space"),
                       detail: String(ui: "The model is downloaded once and stays on this Mac."))
            BenefitRow(symbol: "lock", title: String(ui: "Nothing leaves this Mac"),
                       detail: String(ui: "Your words and screenshots stay here. For longer tasks, go back and pick Claude."))
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 18).fill(Color.white.opacity(0.07)))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Color.white.opacity(0.1)))
    }
}

/// A numbered step in the setup card.
struct GeekStep: View {
    let number: Int
    let title: String
    let detail: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text(verbatim: "\(number)").font(.system(size: 12, weight: .bold)).foregroundStyle(.white)
                .frame(width: 22, height: 22).background(Circle().fill(Onb.accent))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
                Text(detail).font(.system(size: 12)).foregroundStyle(Onb.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
