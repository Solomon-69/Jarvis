// Settings > Model > Claude: which Claude does the thinking and how hard it thinks. What is shown as answering is what the service heard
// from Claude itself (decider.claude_name), not only what was asked for.
import SwiftUI

struct ClaudeSection: View {
    @ObservedObject var config: ConfigFile
    @ObservedObject var supervisor: ServiceSupervisor

    var body: some View {
        Section("Claude") {
            Picker(selection: $config.claudeModel) {
                Text("Sonnet 5.6 (recommended)").tag("")
                Text("Opus").tag("opus")
                Text("Haiku").tag("haiku")
            } label: { SettingLabel("Claude model", "Your choice is used from the next task on.") }
            Picker(selection: $config.claudeEffort) {
                ForEach(ConfigFile.claudeEfforts, id: \.self) { Text($0 == ConfigFile.defaultEffort ? String(ui: "High (recommended)") : MenuNames.label($0)).tag($0) }
            } label: { SettingLabel("Thinking", "More thinking makes fewer mistakes in long jobs; less is a little quicker in short ones.") }
            if let brain = supervisor.brainLine {
                LabeledContent("Answering now") { StateDot(text: brain, color: .green) }
            }
        }
        .onChange(of: config.claudeModel) { config.save() }
        .onChange(of: config.claudeEffort) { config.save() }
    }
}
