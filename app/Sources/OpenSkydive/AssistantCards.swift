// Settings > Model, top: the AI the user already has decides for Jarvis. One row each for Claude, ChatGPT and Gemini (Assistant): what
// it is, whether it is ready, and the one thing to do next. Any other AI comes in below with a key (RelayCards) or from the Mac itself.
import SwiftUI

struct AssistantsSection: View {
    @ObservedObject var supervisor: ServiceSupervisor
    /// The one whose steps are open.
    @State private var open: Assistant?

    private var decider: DeciderStatus? { supervisor.health?.decider }
    /// It decides while its session is attached, unless a model of this Mac or one with a key was picked.
    private func inUse(_ a: Assistant) -> Bool { a.attached(decider) && decider?.delegating == true }

    var body: some View {
        Section {
            ForEach(Assistant.allCases) { a in AssistantRow(assistant: a, inUse: inUse(a), attached: a.attached(decider), open: $open).padding(.vertical, 5) }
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
}

/// One AI: what it is, whether it is in use, and its steps while it is being connected or when that failed.
private struct AssistantRow: View {
    let assistant: Assistant, inUse: Bool, attached: Bool
    @Binding var open: Assistant?
    @ObservedObject private var link: AssistantLink

    init(assistant: Assistant, inUse: Bool, attached: Bool, open: Binding<Assistant?>) {
        (self.assistant, self.inUse, self.attached, _open) = (assistant, inUse, attached, open)
        link = .of(assistant)
    }

    private var shows: Bool { open == assistant && (link.isBusy || link.trouble != nil || (link.state == .connected && !inUse)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                AssistantTile(assistant: assistant)
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: assistant.title).font(.system(size: 14, weight: .semibold))
                    Text(inUse ? assistant.line : assistant.account).font(.system(size: 12)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 8)
                if link.isBusy { PillButton(title: String(ui: "Cancel"), accent: false) { link.cancel() } }
                else if inUse {
                    Label("In use", systemImage: "checkmark.circle.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(OnbStatus.green)
                    Menu {
                        Button("Repair the connection") { begin() }
                        Button("Disconnect") { link.disconnect() }
                    } label: { Image(systemName: "ellipsis.circle").font(.system(size: 15)) }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().accessibilityLabel("More for \(assistant.title)")
                } else {
                    PillButton(title: open == assistant && link.trouble != nil ? String(ui: "Try again") : assistant.binary == nil ? String(ui: "Set up") : String(ui: "Connect"), accent: true) { begin() }
                }
            }
            if shows { AssistantSteps(link: link).padding(.leading, 58) }
        }
        .animation(.spring(response: 0.36, dampingFraction: 0.88), value: shows)
        .accessibilityIdentifier("assistant-\(assistant.rawValue)")
    }

    private func begin() { open = assistant; link.connect() }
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

/// The maker's mark, as on the model cards.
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

/// Every button in Settings: the same capsule, grey, blue for the step to take next, red words for what deletes.
struct PillStyle: ButtonStyle {
    /// The step to take next: blue.
    var accent = false
    func makeBody(configuration: Configuration) -> some View { Pill(configuration: configuration, accent: accent) }

    private struct Pill: View {
        let configuration: Configuration, accent: Bool
        @Environment(\.isEnabled) private var enabled
        @State private var hover = false

        var body: some View {
            configuration.label.font(.system(size: 12.5, weight: .medium)).lineLimit(1)
                .foregroundStyle(accent ? Color.white : configuration.role == .destructive ? Color.red : Color.primary)
                .padding(.horizontal, 13).frame(minHeight: 28)
                .background(Capsule().fill(accent ? Color(hex: BrandPalette.accent).opacity(hover && enabled ? 0.86 : 1) : Color.primary.opacity(hover && enabled ? 0.17 : 0.1))).contentShape(Capsule())
                .scaleEffect(configuration.isPressed ? 0.96 : 1).opacity(enabled ? 1 : 0.45)
                .animation(.easeOut(duration: 0.12), value: configuration.isPressed).animation(.easeOut(duration: 0.12), value: hover)
                .onHover { hover = $0 }
        }
    }
}
