// Updates: asks GitHub for the newest release, and on the user's click puts it in the place of this one and opens it again.
// A download is used only when it matches the release's SHA256SUMS, is signed by the same developer as the running app, passes Apple's
// notarization and has a higher number. Nothing is asked by itself: only the button, the menu line and `--update` get here.
import AppKit

@MainActor
final class Updater: ObservableObject {
    static let shared = Updater()

    enum State: Equatable {
        case idle, checking, current, available(String), downloading, installing, failed(String)
        var isBusy: Bool { self == .checking || self == .downloading || self == .installing }
    }

    @Published private(set) var state = State.idle
    /// The newest release, once GitHub was asked.
    private(set) var found: UpdateSource.Release?

    /// The state in words, under the button's name.
    var line: String {
        switch state {
        case .idle: return String(ui: "Looks on GitHub for a newer version. Your settings stay.")
        case .checking: return String(ui: "Looking for a newer version…")
        case .current: return String(ui: "You have the newest version.")
        case .available(let v): return String(ui: "Version \(v) is ready. Jarvis closes and opens again by itself.")
        case .downloading: return String(ui: "Downloading the new version…")
        case .installing: return String(ui: "Installing. Jarvis opens again in a moment.")
        case .failed(let why): return why
        }
    }

    func check() async {
        guard !state.isBusy else { return }
        state = .checking
        do {
            let latest = try await UpdateSource.latest()
            found = latest
            state = UpdateSource.isNewer(latest.version, than: AppVersion.current) ? .available(latest.version) : .current
        } catch { state = .failed(UpdateFault.words(error)) }
    }

    /// Downloads, checks and prepares the newest version. True: this process must end now; a small script then changes the app and opens it
    /// (`reopen` false: only changes it).
    func install(reopen: Bool = true) async -> Bool {
        guard !state.isBusy else { return false }
        do {
            guard await !Self.isWorking() else { throw UpdateFault.working }
            guard UpdateSwap.canReplace(Bundle.main.bundleURL) else { throw UpdateFault.place }
            state = .downloading
            let release = try await UpdateSource.latest()
            guard UpdateSource.isNewer(release.version, than: AppVersion.current) else { state = .current; return false }
            let folder = try UpdateSwap.workFolder()
            let zip = try await UpdateSource.download(release, to: folder)
            state = .installing
            let app = try await Task.detached { try UpdateSwap.unpack(zip, version: release.version) }.value
            // A task may have begun during the download.
            guard await !Self.isWorking() else { throw UpdateFault.working }
            try UpdateSwap.replaceAfterQuit(Bundle.main.bundleURL, with: app, folder: folder, reopen: reopen)
            return true
        } catch { state = .failed(UpdateFault.words(error)); return false }
    }

    /// Whether a task runs or waits; an update must not cut it off.
    private static func isWorking() async -> Bool {
        guard let url = URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)/health") else { return false }
        var request = URLRequest(url: url)
        request.timeoutInterval = 3
        guard let (data, _) = try? await URLSession.shared.data(for: request),
              let health = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return false }
        let lanes = health["lanes"] as? [String: Any]
        return (health["agent"] as? [String: Any])?["active_run"] is String
            || !((lanes?["running"] as? [Any])?.isEmpty ?? true) || !((lanes?["waiting"] as? [Any])?.isEmpty ?? true)
    }
}

enum UpdateFault: Error {
    case offline, damaged, foreign, working, place

    static func words(_ error: Error) -> String {
        switch error as? UpdateFault {
        case .working: return String(ui: "Jarvis is working on a task. Update when it is done.")
        case .place: return String(ui: "Move Jarvis to your Applications folder first, then update.")
        case .damaged: return String(ui: "The download was damaged. Nothing was changed. Try again.")
        case .foreign: return String(ui: "The download could not be verified. Nothing was changed.")
        case .offline, nil: return String(ui: "GitHub could not be reached. Try again later.")
        }
    }
}
