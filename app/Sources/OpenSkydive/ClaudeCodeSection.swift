// Settings > Connected Agents > Claude Code: three steps, each with its button and what came of it.
import SwiftUI

struct ClaudeCodeSection: View {
    @StateObject private var link = ClaudeCodeLink()
    @State private var note: String?
    @State private var isByHand = false

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 18) {
                SetupStep(n: 1, title: "Claude Code on this Mac") {
                    switch link.state {
                    case .looking: HStack(spacing: 8) { ProgressView().controlSize(.small); Text("Looking…").foregroundStyle(.secondary) }
                    case .missing:
                        Button("Install Claude Code") { note = Assistant.claude.useTerminal() }.buttonStyle(PillStyle(accent: true))
                        Text("Its maker's own installer opens in Terminal, and you sign in there.").foregroundStyle(.secondary)
                    case .apart, .connected: good("Found")
                    }
                    if let note { Text(verbatim: note).foregroundStyle(.red) }
                }
                SetupStep(n: 2, title: "Connect it to Jarvis") {
                    if link.state == .connected {
                        HStack(spacing: 12) {
                            good("Connected")
                            Button("Disconnect") { Task { await link.disconnect() } }.controlSize(.small)
                        }
                    } else {
                        Button { Task { await link.connect() } } label: { Label("Connect", systemImage: "link") }.buttonStyle(PillStyle(accent: true))
                        Text("Adds Jarvis to Claude Code for all your projects. You can take it out again here.").foregroundStyle(.secondary)
                    }
                }
                SetupStep(n: 3, title: "Try it") {
                    Button("Let Claude look at Finder") { Task { await link.tryIt() } }
                    Text("Jarvis turns orange while Claude is in control, and blue again when it is done.").foregroundStyle(.secondary)
                }
                if link.isBusy {
                    HStack(spacing: 8) { ProgressView().controlSize(.small); Text("One moment…").foregroundStyle(.secondary) }
                } else if let said = link.said {
                    Label { Text(verbatim: said.text) } icon: { Image(systemName: said.ok ? "checkmark.circle.fill" : "exclamationmark.triangle.fill").foregroundStyle(said.ok ? .green : .red) }
                }
                DisclosureGroup("Set it up by hand", isExpanded: $isByHand) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Run this in Terminal:")
                        SnippetBox(text: link.command, maxHeight: 60)
                        CopyButton(text: link.command).controlSize(.small)
                    }
                    .padding(.top, 6)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .disabled(link.isBusy)
            .padding(.vertical, 6)
        } header: {
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: "Claude Code").font(.title3.weight(.semibold)).foregroundStyle(.primary)
                Text("Let your own Claude Code work this Mac through Jarvis. Claude Code asks you before it uses Jarvis; clicking in a browser needs the switch under Browsers as well.")
                    .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .textCase(nil)
        }
        .task { await link.look() }
    }

    private func good(_ text: LocalizedStringKey) -> some View {
        Label { Text(text) } icon: { Image(systemName: "checkmark.circle.fill").foregroundStyle(.green) }
    }
}
