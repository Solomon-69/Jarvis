// Settings window, laid out like System Settings: a sidebar with search and drawn pane icons
// (SettingsSidebar) beside the selected pane. The window is Liquid Glass (WindowGlass).
import SwiftUI

struct SettingsView: View {
    @ObservedObject var supervisor: ServiceSupervisor
    var onboarding: () -> Void
    @StateObject private var config = ConfigFile()
    @State private var pane = SettingsView.shownPane ?? SettingsPane.initial
    /// The open pane, kept for the rebuild a language change makes (LocalizedRoot), so the window stays on it.
    private static var shownPane: SettingsPane?
    private static let paneRequested = Notification.Name("OpenSkydiveSettingsPaneRequested")

    /// Shows `pane` in the Settings window: the open window switches to it, a new one starts on it.
    static func request(_ pane: SettingsPane) {
        shownPane = pane
        NotificationCenter.default.post(name: paneRequested, object: pane)
    }
    @State private var query = SettingsPane.initialQuery

    init(supervisor: ServiceSupervisor, onboarding: @escaping () -> Void) {
        self.supervisor = supervisor
        self.onboarding = onboarding
    }

    var body: some View {
        NavigationSplitView {
            SettingsSidebar(supervisor: supervisor, selection: $pane, query: query)
                .frame(minWidth: 230)
                .navigationSplitViewColumnWidth(min: 230, ideal: 230, max: 230)
                .toolbar(removing: .sidebarToggle)
        } detail: {
            page
                .id(pane)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .searchable(text: $query, placement: .sidebar, prompt: "Search")
        .onChange(of: pane) { _, p in Self.shownPane = p }
        .onReceive(NotificationCenter.default.publisher(for: Self.paneRequested)) { n in
            if let p = n.object as? SettingsPane { query = ""; pane = p }
        }
        .onChange(of: query, initial: true) {
            // The first match opens as you type, as in System Settings.
            if let first = SettingsPane.allCases.first(where: { $0.matches(query) }), !pane.matches(query) { pane = first }
        }
        .background(WindowGlass())
        .frame(width: 780, height: 620)
    }

    @ViewBuilder private var page: some View {
        switch pane {
        case .general: GeneralSettings()
        case .shortcuts: SettingsPage(pane: .shortcuts) { ShortcutSettingsSection(settings: AppSettings.shared) }
        case .voice: SettingsPage(pane: .voice) { VoiceSettingsSection(settings: AppSettings.shared) }
        case .skills: SkillsSettings(base: supervisor.baseURL)
        case .model: ModelSettings(config: config, supervisor: supervisor)
        case .agents: AgentsSettings()
        case .service: ServiceSettings(supervisor: supervisor)
        case .permissions: PermissionsSettings(onboarding: onboarding)
        case .browsers: BrowserSettings(supervisor: supervisor)
        }
    }
}

struct GeneralSettings: View {
    @ObservedObject var settings = AppSettings.shared

    /// The slider moves whole seconds; the setting is an Int. No step: 58 tick marks would crowd the track.
    private var messageSeconds: Binding<Double> {
        Binding(get: { Double(settings.messageSeconds) },
                set: { settings.messageSeconds = OutputExpiry.clamp(Int($0.rounded())) })
    }

    var body: some View {
        SettingsPage(pane: .general) {
            Section("App") {
                Toggle("Show Open Skydive in the Dock", isOn: $settings.showInDock)
                Text("Off: Open Skydive runs from the menu bar only and leaves the app switcher.")
                    .font(.caption).foregroundStyle(.secondary)
                LanguagePicker()
            }
            Section("About") {
                LabeledContent("Version", value: AppVersion.current)
                Text("A free, sky-blue copy of OpenSkydive by the OpenSkydive contributors, used under the MIT licence. Not affiliated with OpenAI.")
                    .font(.caption).foregroundStyle(.secondary)
                Link("The original project", destination: AppVersion.original)
            }
            Section("While it works") {
                LabeledContent("Command bar size") {
                    HStack {
                        Slider(value: $settings.hudScale, in: HUDScale.range, step: HUDScale.step).frame(width: 200)
                        Text(verbatim: "\(Int((settings.hudScale * 100).rounded()))%").monospacedDigit().frame(width: 44, alignment: .trailing)
                    }
                }
                Text("Text and size change together. In the bar: ⌘- smaller, ⌘= larger, ⌘0 default; or say \"make the bar smaller\".")
                    .font(.caption).foregroundStyle(.secondary)
                Toggle("Small blob in the top-right corner", isOn: $settings.blob)
                Text("On: a small dot that opens when you point at it, and your own pointer does the clicking. Off: the command bar at the top and a named cursor for each agent.")
                    .font(.caption).foregroundStyle(.secondary)
                LabeledContent("Command bar position") {
                    Button("Reset to center") { HUDPlacement.move(.to("default")) }
                }
                Toggle("Lock position", isOn: $settings.barLocked)
                Text("On: dragging does not move the command bar. Or just say \"lock your position\", \"move to the top left\" or \"reset to center\".")
                    .font(.caption).foregroundStyle(.secondary)
                LabeledContent("Messages disappear after") {
                    HStack {
                        Slider(value: messageSeconds, in: Double(OutputExpiry.range.lowerBound)...Double(OutputExpiry.range.upperBound))
                            .frame(width: 200)
                        Text(verbatim: "\(settings.messageSeconds) s").monospacedDigit().frame(width: 44, alignment: .trailing)
                    }
                }
                Text("A finished task's result fades after this time. Pointing at it keeps it; results that ask you to act stay until you close them. Missed one? Say \"say that again\".")
                    .font(.caption).foregroundStyle(.secondary)
                Toggle("Show results under the command bar", isOn: $settings.resultsAtBar)
                Text("Where you look: under the bar, or under its mark while it works. Off: next to where the task acted.")
                    .font(.caption).foregroundStyle(.secondary)
                LabeledContent("Mouse speed") {
                    Slider(value: $settings.mouseSpeed, in: 0.5...2).frame(width: 200).disabled(!settings.blob)
                }
                Text("How fast the pointer goes to each step while the blob is on. Move the mouse yourself and the pointer is yours; the clicks still land.")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}
