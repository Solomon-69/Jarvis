// Settings > Model, under the three assistants: which model of the one in use does the thinking and how hard it thinks. Only the chosen
// one shows its options, each in the same three rows. What is shown as answering is what the service heard from the assistant itself,
// not only what was asked for.
import SwiftUI

struct AssistantOptions: View {
    @ObservedObject var config: ConfigFile
    @ObservedObject var supervisor: ServiceSupervisor

    private var decider: DeciderStatus? { supervisor.health?.decider }
    private var chosen: Assistant? { decider?.delegating == true ? Assistant.allCases.first { $0.attached(decider) } : nil }

    var body: some View {
        switch chosen {
        case .claude: claude
        case .codex: chatGPT
        case .gemini, nil: EmptyView() // Gemini's own program picks its model
        }
    }

    private var claude: some View {
        Section("Claude") {
            Picker(selection: $config.claudeModel) {
                Text("Sonnet 5.6 (recommended)").tag("")
                Text("Opus").tag("opus")
                Text("Haiku").tag("haiku")
            } label: { SettingLabel("Model", "Your choice is used from the next task on.") }
            Picker(selection: $config.claudeEffort) {
                ForEach(ConfigFile.claudeEfforts, id: \.self) { Text($0 == ConfigFile.defaultEffort ? String(ui: "High (recommended)") : MenuNames.label($0)).tag($0) }
            } label: { thinking }
            if let brain = supervisor.brainLine { answering(brain) }
        }
        .onChange(of: config.claudeModel) { config.save() }
        .onChange(of: config.claudeEffort) { config.save() }
    }

    private var chatGPT: some View {
        Section("ChatGPT") {
            Picker(selection: choice(decider?.codex_model ?? "", "codex_model")) {
                Text("Automatic (recommended)").tag("")
                ForEach(decider?.codex_models ?? []) { Text(verbatim: $0.name).tag($0.id) }
            } label: { SettingLabel("Model", "Your choice is used from the next task on.") }
            Picker(selection: choice(decider?.codex_effort ?? "low", "codex_effort")) {
                ForEach(decider?.codex_efforts ?? ["low"], id: \.self) { Text($0 == "low" ? String(ui: "Low (recommended)") : MenuNames.label($0)).tag($0) }
            } label: { thinking }
            if let name = decider?.codex_name, !name.isEmpty { answering("\(name) · \(MenuNames.label(decider?.codex_effort ?? "low"))") }
        }
    }

    private var thinking: SettingLabel { SettingLabel("Thinking", "More thinking makes fewer mistakes in long jobs; less is a little quicker in short ones.") }
    private func answering(_ name: String) -> some View { LabeledContent("Answering now") { StateDot(text: name, color: .green) } }

    private func choice(_ now: String, _ key: String) -> Binding<String> {
        Binding(get: { now }, set: { picked in Task { await supervisor.setDecider([key: picked]) } })
    }
}
