// Settings panes for Service and Permissions (Connected Agents: AgentsSettings.swift).
import SwiftUI

struct ServiceSettings: View {
    @ObservedObject var supervisor: ServiceSupervisor

    var body: some View {
        SettingsPage(pane: .service) {
            Section("Service") {
                LabeledContent("Status", value: supervisor.status)
                LabeledContent("Endpoint", value: supervisor.baseURL.appendingPathComponent("mcp").absoluteString)
                LabeledContent("Version", value: supervisor.health?.version ?? "—")
                LabeledContent("Vision provider", value: supervisor.health?.provider ?? "—")
                LabeledContent("Model", value: supervisor.health?.model ?? "—")
                LabeledContent("Other assistants", value: supervisor.health?.models?.mcpLabel ?? "—")
                    .help(supervisor.health?.models?.mcpHelp ?? "")
                LabeledContent("Started", value: supervisor.health?.started.map(ConnectedAgents.display) ?? "—")
            }
            Section {
                HStack {
                    // Also after the service exited (#157).
                    Button("Restart service") { supervisor.restartOwnedService() }.disabled(!supervisor.canRestart)
                    Button("Open service log") { NSWorkspace.shared.open(ConnectedAgents.logURL) }
                }
            } footer: {
                Text(supervisor.canRestart
                     ? "The app hosts this service and stops it when you quit."
                     : "Another process (for example a LaunchAgent) runs this service; restart it there to apply changes.")
                    .font(.caption).foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

/// Live status of each macOS approval, with a way to ask for the missing ones.
struct PermissionsSettings: View {
    var onboarding: () -> Void
    @ObservedObject private var access = AppAccess.shared
    @StateObject private var status = PermissionStatus()

    var body: some View {
        SettingsPage(pane: .permissions) {
            Section {
                ForEach(Permission.allCases) { p in
                    let granted = status.granted[p] == true
                    HStack(alignment: .top, spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(p.title)
                            Text(p.detail).font(.caption).foregroundStyle(.secondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer()
                        if granted {
                            Label("Granted", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                        } else {
                            Button("Allow…") { p.request() }
                        }
                    }
                }
            } footer: {
                Text("macOS ties each approval to Jarvis.app. Turning one off in System Settings takes effect at once.")
                    .font(.caption).foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            Section("Apps and folders") {
                HStack {
                    if let now = access.asking { ProgressView().controlSize(.small); Text("Asking about \(now)") } else { Text("macOS asks once for each app Jarvis works in.") }
                    Spacer()
                    Button("Ask now") { access.askAll(again: true) }.disabled(access.asking != nil)
                }
            }
            Section { Button("Review permissions…", action: onboarding) }
        }
        .onAppear { status.start() }
        .onDisappear { status.stop() }
    }
}
