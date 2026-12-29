// Settings panes for Service and Permissions (Connected Agents: AgentsSettings.swift).
import SwiftUI

struct ServiceSettings: View {
    @ObservedObject var supervisor: ServiceSupervisor
    private var running: Bool { switch supervisor.mode { case .owned, .external: return true; default: return false } }

    var body: some View {
        SettingsPage(pane: .service) {
            Section("Now") {
                LabeledContent("Status") { StateDot(text: supervisor.status, color: running ? .green : .orange) }
                LabeledContent("Thinks with", value: supervisor.brainLine ?? supervisor.displayModel)
                LabeledContent("Started", value: supervisor.health?.started.map(ConnectedAgents.display) ?? "—")
                LabeledContent("Version", value: supervisor.health?.version ?? "—")
            }
            Section { CheckMacRow(base: supervisor.baseURL) }
            Section("For other assistants") {
                LabeledContent("Address") {
                    Text(verbatim: supervisor.baseURL.appendingPathComponent("mcp").absoluteString).textSelection(.enabled)
                }
                LabeledContent("Other assistants", value: supervisor.health?.models?.mcpLabel ?? "—")
                    .help(supervisor.health?.models?.mcpHelp ?? "")
                LabeledContent("Reads the screen with", value: supervisor.health?.model ?? "—")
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
    @StateObject private var tour = PermissionTour()

    var body: some View {
        SettingsPage(pane: .permissions) {
            Section { PermissionTourView(tour: tour, status: status).frame(maxWidth: .infinity).padding(.vertical, 6) }
            Section {
                ForEach(Permission.allCases) { p in
                    let granted = status.granted[p] == true
                    PermissionPick(tour: tour, permission: p, logo: 30) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(p.title)
                            Text(p.detail).font(.system(size: 11.5)).foregroundStyle(.secondary).lineSpacing(1.5)
                                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        }
                    } side: {
                        if granted {
                            Label("Granted", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                        } else {
                            Button("Allow…") { tour.show(p); p.request() }
                        }
                    }
                }
            } footer: {
                Text("macOS ties each approval to Jarvis.app. Turning one off in System Settings takes effect at once.")
                    .font(.caption).foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            Section { PermissionPromise(logo: 30) }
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
