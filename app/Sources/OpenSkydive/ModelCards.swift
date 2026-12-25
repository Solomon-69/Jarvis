// Settings > Model, top: the brains Cielito can use, as cards like the voice models. Claude (the user's own Claude
// Code session, ClaudeSession), and local servers: LM Studio, Qwen4 on oMLX (measured) and Qwen2.5-VL on Ollama, whose
// Set up opens ModelSetupSheet with the steps and a prompt an agent can follow. Use adds the provider to config.json
// (docs/models.md presets), makes it active, saves and restarts the service.
// The Provider section below stays the place to edit any provider by hand.
import SwiftUI

struct ModelPreset: Identifiable {
    var id: String { entry.name }
    let entry: ProviderEntry
    let title: String
    let detail: String
    var badge: String? = nil
    var online = false
    var measured: String? = nil
    var brand: String? = nil

    static let qwen = ModelPreset(entry: .localDefault, title: String(ui: "Qwen4 on this Mac (oMLX)"),
                                  detail: String(ui: "**Runs on this Mac**: private, free and no quota. The model Cielito is measured with."),
                                  badge: String(ui: "Most accurate clicks"), measured: String(ui: "20/20 clicks"))
    static let ollama = ModelPreset(entry: ProviderEntry(raw: ["name": "ollama", "baseUrl": "http://127.0.0.1:11434/v1", "model": "qwen2.5vl:7b",
                                                                "convention": "pixels", "stream": true]),
                                    title: String(ui: "Qwen2.5-VL 7B on Ollama"),
                                    detail: String(ui: "**Easiest local install**: one app and one download. Smaller, and not yet measured with Cielito."))
    static let lmstudio = ModelPreset(entry: ProviderEntry(raw: ["name": "lm-studio", "baseUrl": "http://127.0.0.1:1234/v1", "model": "qwen3.5-4b-mlx",
                                                                  "convention": "norm1000", "stream": true]),
                                      title: String(ui: "Qwen3.5 4B on LM Studio"),
                                      detail: String(ui: "**Private and offline**: an app that runs the model on this Mac. Nothing leaves this computer."),
                                      badge: String(ui: "Easiest on this Mac"))
    static let all = [lmstudio, qwen, ollama]
}

struct ModelCardsSection: View {
    @ObservedObject var config: ConfigFile
    @ObservedObject var supervisor: ServiceSupervisor
    /// Stores pasted keys, saves config.json and restarts the service (ModelSettings).
    var apply: () -> Void
    @State private var setup: ModelPreset?
    @State private var up: [String: Bool] = [:]
    @State private var claudeError: String?
    @State private var otherApps = false
    private var claudeAttached: Bool { ClaudeSession.attached(supervisor.health?.decider) }
    /// Claude decides while its session is attached, unless the built-in planner was picked.
    private var claudeInUse: Bool { claudeAttached && supervisor.health?.decider?.delegating == true }
    private func inUse(_ p: ModelPreset) -> Bool {
        !claudeInUse && config.active == p.id && supervisor.health?.models?.agent?.provider == p.id
    }

    var body: some View {
        Section {
            EmptyView()
        } header: {
            VStack(alignment: .leading, spacing: 4) {
                Text("Choose a model").font(.title3.weight(.semibold)).foregroundStyle(.primary)
                Text("The model sees the screen and finds what to click. Use your own Claude, or a brain that lives on this Mac.")
                    .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .textCase(nil)
        }
        claudeCard
        BrainsSection()
        Section {
            Button { withAnimation(.easeInOut(duration: 0.2)) { otherApps.toggle() } } label: {
                HStack {
                    Text("Models from another app: LM Studio, Ollama, oMLX").foregroundStyle(.primary)
                    Spacer()
                    Image(systemName: "chevron.right").font(.system(size: 11, weight: .semibold)).foregroundStyle(.secondary).rotationEffect(.degrees(otherApps ? 90 : 0))
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .sheet(item: $setup, onDismiss: probeAll) { p in
                ModelSetupSheet(preset: p) { use(p) }
            }
            .task {
                probeAll()
                if let id = SettingsPane.initialSheet { setup = ModelPreset.all.first { $0.id == id } }
            }
        }
        if otherApps {
            localCard(.lmstudio)
            localCard(.qwen)
            localCard(.ollama)
        }
    }

    private var claudeCard: some View {
        SettingsCard(icon: BrandTile(brand: "claude-code", symbol: "sparkles"), name: Text(verbatim: "Claude"), highlight: Text("Best results"),
                     detail: Text("**Your own Claude Code**: it runs out of sight. You sign in once, yourself. Cielito never sees that sign-in."),
                     chips: [claudeInUse ? cardChip("checkmark.circle.fill", Text("In use")) : nil, cardChip("cloud", Text("Online")),
                             claudeAttached ? cardChip("circle.fill", Text("Running"), tint: .green) : cardChip("circle", Text("Not running"), tint: .secondary),
                             editionChip(.convenient)].compactMap { $0 },
                     selected: claudeInUse) {
            if claudeAttached {
                if !claudeInUse { Button("Use") { Task { await supervisor.setDecider(["decider": "auto"]) } } }
            } else if ClaudeSession.binary == nil {
                Button("Get Claude Code") { NSWorkspace.shared.open(ClaudeSession.website) }
            } else {
                Button { Task { claudeError = await ClaudeSession.start() } } label: { Label("Start Claude", systemImage: "play.fill") }.buttonStyle(.borderedProminent)
            }
        } extra: {
            if let claudeError { Text(claudeError).font(.caption).foregroundStyle(.red) }
        }
    }

    private func localCard(_ p: ModelPreset) -> some View {
        let inUse = inUse(p)
        var chips = [AnyView]()
        if inUse { chips.append(cardChip("checkmark.circle.fill", Text("In use"))) }
        chips.append(editionChip(.geek))
        chips.append(cardChip("internaldrive", Text("Local")))
        if let m = p.measured { chips.append(cardChip("scope", Text(verbatim: m))) } else { chips.append(cardChip("questionmark.circle", Text("Untested"))) }
        switch up[p.id] {
        case true?: chips.append(cardChip("circle.fill", Text("Running"), tint: .green))
        case false?: chips.append(cardChip("circle", Text("Not running"), tint: .secondary))
        case nil: break
        }
        return SettingsCard(icon: BrandTile(symbol: "desktopcomputer"), name: Text(verbatim: p.title), highlight: p.badge.map { Text(verbatim: $0) },
                            detail: markdown(p.detail), chips: chips, selected: inUse) {
            if up[p.id] == true {
                if !inUse { Button("Use") { use(p) } }
            } else {
                Button { setup = p } label: { Label("Set up", systemImage: "wand.and.stars") }.buttonStyle(.borderedProminent)
            }
        } extra: { EmptyView() }
    }

    /// Adds the preset when config.json lacks a provider of that name, makes it the active one, saves and restarts.
    /// A planner provider picked in the Agent section would win over the active one (planner-pick.js), so it follows the
    /// pick; an attached Claude would decide instead, so the built-in planner takes over.
    private func use(_ p: ModelPreset) {
        if !config.providers.contains(where: { $0.name == p.id }) { config.providers.append(p.entry) }
        config.active = p.id
        config.agentProvider = p.id
        if claudeAttached { config.decider = "local" }
        apply()
    }

    private func probeAll() {
        for p in ModelPreset.all {
            let base = config.providers.first { $0.name == p.id }?.baseUrl ?? p.entry.baseUrl
            Task { up[p.id] = await LocalModelProbe.models(base) != nil }
        }
    }

    private func markdown(_ s: String) -> Text { Text((try? AttributedString(markdown: s)) ?? AttributedString(s)) }
}
