// Lets the user's own Claude Code work the Mac through Jarvis: its command line adds this app's service as an MCP server for every
// project of this user, or takes it out again. Claude Code keeps its own settings; this app only runs its commands, when the user presses.
import Foundation

@MainActor
final class ClaudeCodeLink: ObservableObject {
    enum State: Equatable { case looking, missing, apart, connected }
    static let name = "jarvis"
    @Published private(set) var state = State.looking
    @Published private(set) var isBusy = false
    /// What the last press gave: a line to show, and whether it went well.
    @Published private(set) var said: (text: String, ok: Bool)?

    nonisolated static func url(port: Int) -> String { "http://127.0.0.1:\(port)/mcp?client=claude-code" }
    nonisolated static func add(_ url: String) -> [String] { ["mcp", "add", "--scope", "user", "--transport", "http", name, url] }
    private var url: String { Self.url(port: AppSettings.shared.servicePort) }
    /// The same by hand, in Terminal.
    var command: String { "claude " + Self.add("\"\(url)\"").joined(separator: " ") }

    func look() async {
        guard let claude = Assistant.claude.binary else { state = .missing; return }
        // Its answer names the address: one left from another port does not count.
        let got = await Self.run(claude, ["mcp", "get", Self.name], seconds: 20)
        state = got.ok && got.text.contains(url) ? .connected : .apart
    }

    func connect() async {
        await press { claude in
            _ = await Self.run(claude, ["mcp", "remove", "--scope", "user", Self.name], seconds: 20) // an older address, if any
            let got = await Self.run(claude, Self.add(self.url), seconds: 20)
            return got.ok ? (String(ui: "Connected. New Claude Code sessions can use Jarvis; restart the ones that are open."), true) : (got.text, false)
        }
    }

    func disconnect() async {
        await press { claude in
            let got = await Self.run(claude, ["mcp", "remove", "--scope", "user", Self.name], seconds: 20)
            return got.ok ? (String(ui: "Claude Code no longer uses Jarvis."), true) : (got.text, false)
        }
    }

    /// Claude looks at Finder through Jarvis and gives the Mac back: the whole way, both directions, with nothing changed.
    func tryIt() async {
        await press { claude in
            let config = "{\"mcpServers\":{\"\(Self.name)\":{\"type\":\"http\",\"url\":\"\(self.url)\"}}}", tool = "mcp__\(Self.name)__"
            let ask = "Call the \(Self.name) tool observe with app \"Finder\". Then call its tool release. Then answer with the single word READY."
            let got = await Self.run(claude, ["-p", ask, "--model", "haiku", "--mcp-config", config, "--strict-mcp-config", "--allowedTools", "\(tool)observe,\(tool)release"], seconds: 90)
            return got.ok && got.text.contains("READY") ? (String(ui: "It works: Claude looked at Finder through Jarvis."), true) : (got.text.isEmpty ? String(ui: "Claude did not answer. Try again.") : got.text, false)
        }
    }

    private func press(_ work: @escaping (URL) async -> (String, Bool)) async {
        guard !isBusy, let claude = Assistant.claude.binary else { return await look() }
        isBusy = true
        said = nil
        let (text, ok) = await work(claude)
        said = (String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(300)), ok)
        await look()
        isBusy = false
    }

    private nonisolated static func run(_ program: URL, _ arguments: [String], seconds: TimeInterval) async -> (text: String, ok: Bool) {
        await withCheckedContinuation { done in
            DispatchQueue.global(qos: .userInitiated).async {
                // A file and not a pipe: a helper that outlives Claude would keep a pipe open and this waiting for ever.
                let p = Process(), file = FileManager.default.temporaryDirectory.appendingPathComponent("jarvis-claude-\(UUID().uuidString)")
                defer { try? FileManager.default.removeItem(at: file) }
                guard FileManager.default.createFile(atPath: file.path, contents: nil, attributes: [.posixPermissions: 0o600]), let out = try? FileHandle(forWritingTo: file) else { return done.resume(returning: ("", false)) }
                p.executableURL = program
                p.arguments = arguments
                p.currentDirectoryURL = FileManager.default.temporaryDirectory // no project's own settings
                var env = ProcessInfo.processInfo.environment
                // One installed with Node starts through `node`, which an app opened from the Dock does not find by itself.
                env["PATH"] = [program.deletingLastPathComponent().path, "/opt/homebrew/bin", "/usr/local/bin", env["PATH"] ?? "/usr/bin:/bin"].joined(separator: ":")
                p.environment = env
                p.standardInput = FileHandle.nullDevice
                p.standardOutput = out
                p.standardError = out
                do { try p.run() } catch { return done.resume(returning: (error.localizedDescription, false)) }
                let late = DispatchWorkItem { p.terminate() }
                DispatchQueue.global().asyncAfter(deadline: .now() + seconds, execute: late)
                p.waitUntilExit()
                late.cancel()
                try? out.close()
                let data = (try? Data(contentsOf: file)) ?? Data()
                done.resume(returning: (String(decoding: data, as: UTF8.self), p.terminationStatus == 0))
            }
        }
    }
}
