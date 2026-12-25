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
            HStack(spacing: 16) {
                BrainHero(chosen: chosen(.claude)) { choose(.claude) }
                VStack(spacing: 12) {
                    BrainCard(assistant: .codex, chosen: chosen(.codex)) { choose(.codex) }
                    BrainCard(assistant: .gemini, chosen: chosen(.gemini)) { choose(.gemini) }
                    BrainCard(assistant: nil, tag: String(ui: "Free, works offline"), chosen: chosen(nil)) { choose(nil) }
                }
            }
            .frame(height: 324)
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

/// The recommended choice, large: its mark, what it takes, and the button that says what happens.
struct BrainHero: View {
    let chosen: Bool
    let action: () -> Void
    @State private var hover = false

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) {
                    AssistantTile(assistant: .claude, size: 72)
                    Spacer()
                    EditionTag(title: String(ui: "Best results"))
                }
                Spacer()
                Text(verbatim: Assistant.claude.title).font(.system(size: 32, weight: .bold)).tracking(-0.6).foregroundStyle(.white)
                Text(Assistant.claude.line).font(.system(size: 15)).foregroundStyle(.white.opacity(0.72)).padding(.top, 4)
                HStack(spacing: 8) {
                    Text(chosen ? "Continue with Claude" : "Use Claude")
                    Image(systemName: "arrow.right")
                }
                .font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                .frame(maxWidth: .infinity).frame(height: 44)
                .background(Capsule().fill(Onb.accent))
                .brightness(hover ? 0.06 : 0)
                .padding(.top, 22)
            }
            .padding(24)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 22).fill(LinearGradient(colors: [Color(hex: 0x17345f), Color(hex: 0x10161f)], startPoint: .topLeading, endPoint: .bottomTrailing)))
            .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Color.white.opacity(hover ? 0.28 : 0.14)))
            .contentShape(RoundedRectangle(cornerRadius: 22))
        }
        .buttonStyle(.plain)
        .onHover { hover = $0 }
        .animation(.easeOut(duration: 0.15), value: hover)
        .accessibilityIdentifier("brain-claude")
    }
}

/// One choice: the maker's mark, its name, what it takes, and an arrow. The whole card is the button.
struct BrainCard: View {
    let assistant: Assistant?
    var tag: String? = nil
    let chosen: Bool
    let action: () -> Void
    @State private var hover = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 16) {
                if let assistant { AssistantTile(assistant: assistant) } else { BrandTile(symbol: "laptopcomputer") }
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 8) {
                        Text(verbatim: assistant?.title ?? String(ui: "On this Mac")).font(.system(size: 18, weight: .semibold)).foregroundStyle(.white)
                        if let tag { EditionTag(title: tag) }
                    }
                    Text(assistant?.line ?? String(ui: "A model you download once. Private, and no sign-in.")).font(.system(size: 13)).foregroundStyle(Onb.secondary)
                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                Image(systemName: chosen ? "checkmark" : "arrow.right").font(.system(size: 14, weight: .bold))
                    .foregroundStyle(chosen || hover ? Color.white : Onb.secondary)
                    .frame(width: 34, height: 34).background(Circle().fill(chosen || hover ? Onb.accent : Color.white.opacity(0.1)))
            }
            .padding(.horizontal, 18)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 18).fill(Color(white: hover ? 0.17 : 0.12)))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(chosen ? Onb.accent.opacity(0.8) : Color.white.opacity(0.1), lineWidth: chosen ? 1.5 : 1))
            .contentShape(RoundedRectangle(cornerRadius: 18))
        }
        .buttonStyle(.plain)
        .onHover { hover = $0 }
        .animation(.easeOut(duration: 0.15), value: hover)
        .accessibilityIdentifier("brain-\(assistant?.rawValue ?? "mac")")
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
