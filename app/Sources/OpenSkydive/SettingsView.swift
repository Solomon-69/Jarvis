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
            SettingsSidebar(supervisor: supervisor, selection: $pane, query: $query)
                .frame(minWidth: 230)
                .navigationSplitViewColumnWidth(min: 230, ideal: 230, max: 230)
                .toolbar(removing: .sidebarToggle)
        } detail: {
            page
                .id(pane)
                .frame(minHeight: 0, maxHeight: .infinity, alignment: .top)
                .frame(maxWidth: .infinity)
        }
        .onChange(of: pane) { _, p in Self.shownPane = p }
        .onReceive(NotificationCenter.default.publisher(for: Self.paneRequested)) { n in
            if let p = n.object as? SettingsPane { query = ""; pane = p }
        }
        .onChange(of: query, initial: true) {
            // The first match opens as you type, as in System Settings.
            if let first = SettingsPane.allCases.first(where: { $0.matches(query) }), !pane.matches(query) { pane = first }
        }
        .tint(.sky)
        .background(WindowGlass())
        .frame(width: 780, height: 620)
    }

    @ViewBuilder private var page: some View {
        switch pane {
        case .general: GeneralSettings()
        case .shortcuts: SettingsPage(pane: .shortcuts) { ShortcutSettingsSection(settings: AppSettings.shared) }
        case .voice: SettingsPage(pane: .voice) { VoiceSettingsSection(settings: AppSettings.shared) }
        case .rules: RulesSettings(base: supervisor.baseURL)
        case .skills: SkillsSettings(base: supervisor.baseURL)
        case .model: ModelSettings(config: config, supervisor: supervisor)
        case .agents: AgentsSettings()
        case .service: ServiceSettings(supervisor: supervisor)
        case .permissions: PermissionsSettings(onboarding: onboarding)
        case .browsers: BrowserSettings(supervisor: supervisor)
        }
    }
}
