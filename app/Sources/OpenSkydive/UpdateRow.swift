// Settings > General > About: the version with the button that updates Jarvis. Also the same as a line in the menus, and `--update`.
import SwiftUI

struct UpdateRow: View {
    @ObservedObject var updater = Updater.shared

    var body: some View {
        LabeledContent {
            HStack(spacing: 10) {
                if updater.state.isBusy { ProgressView().controlSize(.small) }
                if case .available = updater.state {
                    Button("Update now") { Task { if await updater.install() { NSApp.terminate(nil) } } }.buttonStyle(.borderedProminent).tint(.sky)
                } else {
                    Button("Check for updates") { Task { await updater.check() } }.disabled(updater.state.isBusy)
                }
            }
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                Text("Version \(AppVersion.current)")
                Text(verbatim: updater.line).font(.system(size: 11.5)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .padding(.vertical, 2)
        }
    }
}

extension AppDelegate {
    /// The menu line: opens Settings, where the button and its answer are, and looks at once.
    @objc func checkForUpdates() {
        SettingsView.request(.general)
        showSettings()
        Task { await Updater.shared.check() }
    }
}

extension Updater {
    /// `--update`: updates this copy without a window or opening it again, for the automatic check of the whole way.
    static func fromCommandLine() -> Never {
        Task { @MainActor in
            await shared.check()
            print(shared.line)
            if case .available = shared.state { _ = await shared.install(reopen: false); print(shared.line) }
            exit(shared.state == .current || shared.state == .installing ? 0 : 1)
        }
        RunLoop.main.run()
        exit(1)
    }
}
