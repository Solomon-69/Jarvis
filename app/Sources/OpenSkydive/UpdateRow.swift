// Settings > General, first: the version, what is new in it, and the button that updates Jarvis. Also the same as a line in the menus, and `--update`.
import SwiftUI

struct UpdateSection: View {
    @ObservedObject var updater = Updater.shared
    @State private var open = false

    private var ready: Bool { if case .available = updater.state { return true }; return false }

    var body: some View {
        Section {
            HStack(spacing: 14) {
                AppIconTile(size: 46)
                VStack(alignment: .leading, spacing: 3) {
                    Text(verbatim: "Jarvis \(AppVersion.current)").font(.system(size: 15, weight: .semibold))
                    Text(verbatim: updater.line).font(.system(size: 12)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 8)
                if updater.state.isBusy { ProgressView().controlSize(.small) }
                PillButton(title: ready ? String(ui: "Update now") : String(ui: "Check for updates"), symbol: ready ? "arrow.down" : nil, accent: ready) {
                    Task { if ready { if await updater.install() { NSApp.terminate(nil) } } else { await updater.check() } }
                }
                .disabled(updater.state.isBusy).opacity(updater.state.isBusy ? 0.5 : 1)
            }
            .padding(.vertical, 5)
            if let (version, line, page) = shown {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .firstTextBaseline) {
                        Text("New in \(version)").font(.system(size: 13, weight: .semibold))
                        Spacer(minLength: 8)
                        Link("All changes", destination: page).font(.system(size: 12, weight: .medium)).foregroundStyle(Color.link)
                    }
                    Text(verbatim: line).font(.system(size: 12.5)).foregroundStyle(.secondary).lineSpacing(1.5).fixedSize(horizontal: false, vertical: true)
                }
                .padding(.vertical, 4)
            }
        }
        .animation(.snappy(duration: 0.25), value: updater.state)
    }

    /// The version that waits, once GitHub was asked; until then the one that runs.
    private var shown: (String, String, URL)? {
        if let new = updater.found, ready, let line = new.news { return (new.version, line, new.page) }
        guard let mine = News.mine else { return nil }
        return (mine.version, mine.line, AppVersion.page(of: mine.version))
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
