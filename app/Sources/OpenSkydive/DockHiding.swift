// "Hide the Dock while Jarvis runs" (off by default). A small process of the helper does it and waits (native DockKeeper), so that the Dock
// comes back after a crash of the app as well.
import Foundation

@MainActor
final class DockHiding {
    static let shared = DockHiding()
    private var keeper: Process?
    private static let helper = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/JarvisHelper.app/Contents/MacOS/JarvisHelper")
    /// The keeper ends with this when the person has shown the Dock themselves.
    private static let theirs: Int32 = 3

    /// At the start of the app, and whenever the setting changes. `letGo`: the person showed the Dock again, so the setting goes off.
    func set(_ on: Bool, letGo: @escaping @MainActor () -> Void = {}) {
        guard on else { stop(); return }
        guard keeper?.isRunning != true else { return }
        keeper = run(["--dock-keeper", "\(ProcessInfo.processInfo.processIdentifier)"]) { code in if code == Self.theirs { letGo() } }
    }

    /// Puts back what a time that was cut off left behind.
    func tidyUp() { _ = run(["--dock-back"]) { _ in } }

    /// The keeper shows the Dock again and ends.
    func stop() { keeper?.terminate(); keeper = nil }

    private func run(_ args: [String], done: @escaping @MainActor (Int32) -> Void) -> Process? {
        guard FileManager.default.isExecutableFile(atPath: Self.helper.path) else { return nil }
        let p = Process()
        p.executableURL = Self.helper
        p.arguments = args
        p.terminationHandler = { ended in let code = ended.terminationStatus; Task { @MainActor in done(code) } }
        do { try p.run() } catch { NSLog("Jarvis: the Dock keeper did not start: \(error.localizedDescription)"); return nil }
        return p
    }
}

extension AppSettings {
    func applyDock() { DockHiding.shared.set(hideDock) { [weak self] in self?.hideDock = false } }

    /// The service clears the screen for each task; it is told when that is switched.
    func applyClearStage() {
        let client = AgentClient(base: URL(string: "http://127.0.0.1:\(servicePort)")!), on = clearStage
        Task { _ = try? await client.post("agent/clear-stage", ["on": on]) }
    }

    /// Off by itself: a finished race stands on a public list, so only the person of this Mac decides it.
    func applyFinishRaces() {
        let client = AgentClient(base: URL(string: "http://127.0.0.1:\(servicePort)")!), on = finishRaces
        Task { _ = try? await client.post("agent/finish-races", ["on": on]) }
    }

    /// The service keeps the limit; it is told when it changes.
    func applyAppLimit() {
        let client = AgentClient(base: URL(string: "http://127.0.0.1:\(servicePort)")!), most = appLimit
        Task { _ = try? await client.post("agent/app-limit", ["most": most]) }
    }
}
