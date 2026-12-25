// Settings > Model, top: the AI the user already has decides for Jarvis. One row each for Claude, ChatGPT and Gemini (Assistant): what
// it is, whether it is ready, and the one thing to do next. Any other AI comes in below with a key (RelayCards) or from the Mac itself.
import SwiftUI

struct AssistantsSection: View {
    @ObservedObject var supervisor: ServiceSupervisor
    @State private var waiting: Assistant?
    @State private var problem: String?

    private var decider: DeciderStatus? { supervisor.health?.decider }
    /// It decides while its session is attached, unless a model of this Mac or one with a key was picked.
    private func inUse(_ a: Assistant) -> Bool { a.attached(decider) && decider?.delegating == true }

    var body: some View {
        Section {
            ForEach(Assistant.allCases) { a in row(a).padding(.vertical, 5) }
            if let problem { Text(problem).font(.caption).foregroundStyle(.red) }
        } header: {
            VStack(alignment: .leading, spacing: 4) {
                Text("Choose a model").font(.title3.weight(.semibold)).foregroundStyle(.primary)
                Text("This is the brain that decides what to do. Use the AI you already have, or one that lives on this Mac.")
                    .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .textCase(nil)
        } footer: {
            Text("Each runs out of sight with the plan you already have, so none of their windows has to be open. You sign in yourself, with the maker's own sign-in. Jarvis never sees it.")
                .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func row(_ a: Assistant) -> some View {
        HStack(spacing: 12) {
            AssistantTile(assistant: a)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(verbatim: a.title).font(.system(size: 14, weight: .semibold))
                    if a == .claude { BrainTag(text: String(ui: "Best results"), accent: true) }
                }
                Text(a.line).font(.system(size: 12)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            if inUse(a) {
                Label("In use", systemImage: "checkmark.circle.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(OnbStatus.green)
            } else if waiting == a {
                HStack(spacing: 6) { ProgressView().controlSize(.small); Text("Sign in in Terminal…").font(.system(size: 12)).foregroundStyle(.secondary) }
            } else {
                PillButton(title: a.binary == nil ? String(ui: "Set up") : String(ui: "Use"), accent: a.binary != nil) { start(a) }
            }
        }
        .accessibilityIdentifier("assistant-\(a.rawValue)")
    }

    private func start(_ a: Assistant) {
        waiting = a
        Task {
            problem = await a.start()
            // The row follows the service (inUse); the wait ends with it, or when the sign-in was given up.
            for _ in 0..<(problem == nil ? 150 : 0) where !inUse(a) && waiting == a { try? await Task.sleep(for: .seconds(2)) }
            if waiting == a { waiting = nil }
        }
    }
}

extension Assistant {
    /// What it is and what it takes, in one line.
    var line: String {
        switch self {
        case .claude: return String(ui: "Your Claude plan, through Claude Code.")
        case .codex: return String(ui: "Your ChatGPT plan, through OpenAI's Codex.")
        case .gemini: return String(ui: "Your Google account, through Google's Antigravity.")
        }
    }
}

/// The maker's mark on the white tile of the model cards; Gemini's four-pointed star is a system symbol.
struct AssistantTile: View {
    let assistant: Assistant
    var size: CGFloat = 46
    var body: some View { BrandTile(brand: assistant.brand, symbol: "sparkle", size: size) }
}

/// The one button of a model row: a capsule that answers the pointer, blue for the step to take next.
struct PillButton: View {
    let title: String
    var symbol: String? = nil
    var accent = true
    var wide = false
    let action: () -> Void
    @State private var hover = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                if let symbol { Image(systemName: symbol).font(.system(size: 11, weight: .bold)) }
                Text(title).font(.system(size: 13, weight: .semibold))
            }
            .foregroundStyle(accent ? Color.white : Color.primary)
            .frame(maxWidth: wide ? .infinity : nil).padding(.horizontal, 14).frame(height: 30)
            .background(Capsule().fill(accent ? Color(hex: BrandPalette.accent).opacity(hover ? 0.86 : 1) : Color.primary.opacity(hover ? 0.16 : 0.1)))
            .contentShape(Capsule())
        }
        .buttonStyle(PressScale())
        .onHover { hover = $0 }
        .animation(.easeOut(duration: 0.12), value: hover)
    }

    private struct PressScale: ButtonStyle {
        func makeBody(configuration: Configuration) -> some View {
            configuration.label.scaleEffect(configuration.isPressed ? 0.96 : 1).animation(.easeOut(duration: 0.12), value: configuration.isPressed)
        }
    }
}
