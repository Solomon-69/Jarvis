// Onboarding page 2: who does the thinking. Claude, ChatGPT and Gemini each use the plan the user already has (OnboardingAssistant);
// "On this Mac" downloads a model (OnboardingGeek). The pick is saved (AppSettings.edition and assistant); Back returns here.
import SwiftUI

enum Edition: String {
    case convenient, geek
    var title: String { self == .geek ? String(ui: "On this Mac") : String(ui: "Your AI") }
}

struct EditionPage: View {
    /// nil: a model on this Mac.
    var choose: (Assistant?) -> Void
    @ObservedObject var settings: AppSettings

    private func chosen(_ a: Assistant?) -> Bool {
        a == nil ? settings.edition == .geek : settings.edition == .convenient && settings.assistant == a
    }

    var body: some View {
        OnbPage(title: String(ui: "Who does the thinking?"), subtitle: String(ui: "Pick the AI you already use, or one that lives on this Mac. You can switch at any time.")) {
            BrainOptions(chosen: chosen, choose: choose)
        } footer: {
            Label("Another AI? Add it with a key later, in Settings › Model.", systemImage: "key")
                .font(.system(size: 13, weight: .medium)).foregroundStyle(.white.opacity(0.8))
                .padding(.horizontal, 14).frame(height: 34)
                .background(Capsule().fill(Color(white: 0.13)))
                .overlay(Capsule().strokeBorder(Color.white.opacity(0.12)))
            Spacer()
        }
    }
}

/// A small neutral tag: "Geek edition" beside a feature the user sets up, "Current" on the chosen edition.
struct EditionTag: View {
    let title: String

    var body: some View {
        Text(title).font(.system(size: 11, weight: .semibold)).foregroundStyle(.white)
            .padding(.horizontal, 8).frame(height: 20)
            .background(Capsule().fill(Color.white.opacity(0.12)))
            .overlay(Capsule().strokeBorder(Color.white.opacity(0.18)))
            .fixedSize()
    }
}
