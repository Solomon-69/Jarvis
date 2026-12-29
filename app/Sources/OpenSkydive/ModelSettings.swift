// Model settings: model cards to pick or set up (ModelCardsSection), relays and custom APIs (RelayCardsSection),
// the vision/agent provider (written to config.json), speed, custom instructions and resetting the agent's memory.
import SwiftUI

struct ModelSettings: View {
    @ObservedObject var config: ConfigFile
    @ObservedObject var supervisor: ServiceSupervisor
    @State private var memoryNote = ""
    @State private var pastedKey = ""
    @State private var advanced = false

    var body: some View {
        SettingsPage(pane: .model) {
            ModelCardsSection(config: config, supervisor: supervisor) {
                storeKey()
                config.save()
                supervisor.restartOwnedService()
            }
            RelayCardsSection(config: config, supervisor: supervisor)
            Section("How it decides") {
                Picker("Decider", selection: $config.decider) {
                    Text("Automatic").tag("auto")
                    Text("Only the connected assistant").tag("mcp")
                    Text("Only the model on this Mac").tag("local")
                }
                Picker("Planner provider", selection: $config.agentProvider) {
                    Text("Same as vision provider").tag("")
                    ForEach(config.providers) { Text("\($0.name) (\($0.model))").tag($0.name) }
                }
                Picker("Model speed", selection: $config.speed) {
                    Text("Fast").tag("fast")
                    Text("Balanced").tag("balanced")
                    Text("Thorough").tag("thorough")
                }
                .pickerStyle(.segmented)
            }
            Section("Instructions and memory") {
                VStack(alignment: .leading, spacing: 7) {
                    SettingLabel("Custom instructions", "What Jarvis should always keep in mind, in your own words.")
                    TextEditor(text: $config.instructions)
                        .font(.system(size: 12.5)).scrollContentBackground(.hidden).padding(6)
                        .frame(height: 76)
                        .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Color.primary.opacity(0.05)))
                        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Color.primary.opacity(0.10)))
                }
                LabeledContent {
                    Button("Reset memory…", role: .destructive, action: resetMemory)
                } label: {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("What it remembers")
                        if !memoryNote.isEmpty { Text(memoryNote).font(.system(size: 11.5)).foregroundStyle(.secondary) }
                    }
                }
            }
            Section {
                DisclosureGroup(isExpanded: $advanced) { providerRows } label: {
                    SettingLabel("Advanced: a model you connect yourself", "Its address, its name and its key. Most people never need this.")
                }
            }
        }
        // The Save row stays in view below the scrolling form, and an edit left unsaved is written when the page
        // closes (another pane, or the app quits) instead of being dropped.
        .safeAreaInset(edge: .bottom, spacing: 0) { if edited || config.error != nil { saveBar.transition(.move(edge: .bottom).combined(with: .opacity)) } }
        .animation(.snappy(duration: 0.25), value: edited)
        .onDisappear(perform: saveIfEdited)
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.willTerminateNotification)) { _ in saveIfEdited() }
    }

    @ViewBuilder private var providerRows: some View {
        Picker("Active provider", selection: $config.active) {
            ForEach(config.providers) { Text($0.name).tag($0.name) }
        }
        if let i = config.activeIndex {
            TextField("Name", text: Binding(
                get: { config.providers[i].name },
                set: { config.renameActive(to: $0) }
            ))
            TextField("Base URL", text: $config.providers[i].baseUrl)
            TextField("Model", text: $config.providers[i].model)
            Picker("Coordinates", selection: $config.providers[i].convention) {
                ForEach(ConfigFile.conventions, id: \.self) { Text($0).tag($0) }
            }
            Toggle("Stream responses", isOn: $config.providers[i].stream)
            ModelKeyField(provider: config.providers[i].name, pasted: $pastedKey)
            TextField("Name of the saved key", text: $config.providers[i].apiKeyEnv, prompt: Text("none (local)"))
        }
        HStack {
            Button("Add provider") { config.addProvider() }
            Button("Remove") { config.removeActive() }.disabled(config.providers.count < 2)
        }
        Text("Written to \(config.url.path). The service reads it when it starts. Only local-qwen4 has been measured; check a new model's coordinate convention before relying on it.")
                    .font(.caption).foregroundStyle(.secondary)
    }

    private var edited: Bool { config.hasUnsavedChanges || !pastedKey.isEmpty }

    private var saveBar: some View {
        HStack {
            Button("Save") { storeKey(); config.save() }.keyboardShortcut("s")
            Button("Save and restart service") {
                storeKey()
                config.save()
                supervisor.restartOwnedService()
            }
            .disabled(!supervisor.ownsService)
            Spacer()
            if let e = config.error { Text(e).foregroundStyle(.red).font(.caption) }
            else if edited { Text("Unsaved changes").foregroundStyle(.orange).font(.caption) }
            else if config.savedAt != nil { Text("Saved").foregroundStyle(.secondary).font(.caption) }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 10)
        .background(.bar)
    }

    private func saveIfEdited() {
        guard edited else { return }
        storeKey()
        config.save()
    }

    /// A pasted key goes to the Keychain under the provider being edited; the field then clears.
    private func storeKey() {
        guard !pastedKey.isEmpty, let i = config.activeIndex else { return }
        ModelKeys.save(pastedKey, for: config.providers[i].name)
        pastedKey = ""
    }

    /// Asks the agent loop to forget, then removes its memory file if one exists.
    private func resetMemory() {
        let alert = NSAlert()
        alert.messageText = String(ui: "Reset what Jarvis remembers?")
        alert.informativeText = String(ui: "Learned preferences and past task notes are deleted. Settings stay.")
        alert.addButton(withTitle: String(ui: "Reset"))
        alert.addButton(withTitle: String(ui: "Cancel"))
        alert.ask { yes in if yes { forget() } }
    }

    private func forget() {
        Task {
            var req = URLRequest(url: supervisor.baseURL.appendingPathComponent("agent/memory/reset"))
            req.httpMethod = "POST"
            let status = (try? await URLSession.shared.data(for: req))?.1 as? HTTPURLResponse
            let file = ConnectedAgents.logURL.deletingLastPathComponent().appendingPathComponent("agent-memory.json")
            let removed = (try? FileManager.default.removeItem(at: file)) != nil
            memoryNote = status?.statusCode == 200 || removed ? String(ui: "Memory cleared") : String(ui: "Nothing to clear yet")
        }
    }
}
