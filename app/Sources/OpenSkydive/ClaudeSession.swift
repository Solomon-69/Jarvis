// Start Claude: opens Terminal with the user's own, unmodified Claude Code, attached to the command bar as its decider
// (`open-skydive claude`, src/channel/launch.js). The user signs in and answers Claude Code's own questions there. This
// app never reads, copies or stores that sign-in; it only sees whether a session is attached (health.decider.bridges).
import AppKit

@MainActor
enum ClaudeSession {
    /// Where Claude Code says how to install it.
    static let website = URL(string: "https://claude.com/claude-code")!

    /// The installed `claude` command, or nil.
    static var binary: URL? {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        return ["\(home)/.local/bin/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude", "\(home)/.claude/local/claude"]
            .first { FileManager.default.isExecutableFile(atPath: $0) }.map(URL.init(fileURLWithPath:))
    }

    static func attached(_ decider: DeciderStatus?) -> Bool {
        decider?.bridges.contains { $0.client.lowercased().contains("claude") } ?? false
    }

    /// Opens the session in Terminal; returns why it could not, or nil.
    static func start() -> String? {
        let port = AppSettings.shared.servicePort
        guard let claude = binary else { return String(ui: "Claude Code is not installed on this Mac yet.") }
        guard let node = ServiceSupervisor.nodeBinary(), let script = ServiceSupervisor.serviceScript() else {
            return String(ui: "Node.js or the service files were not found")
        }
        let dir = StateDir.url.appendingPathComponent("claude"), file = dir.appendingPathComponent("Start Claude.command")
        let text = """
        #!/bin/zsh
        # Written by Open Skydive (Start Claude). Your own Claude Code decides the command bar's tasks while this window is open.
        export OPENSKYDIVE_PORT=\(port)
        export CLAUDE_BIN=\(quote(claude.path))
        exec \(quote(node.path)) \(quote(script.path)) claude

        """
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try text.write(to: file, atomically: true, encoding: .utf8)
            try FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: file.path)
        } catch { return error.localizedDescription }
        let terminal = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Terminal") ?? URL(fileURLWithPath: "/System/Applications/Utilities/Terminal.app")
        NSWorkspace.shared.open([file], withApplicationAt: terminal, configuration: NSWorkspace.OpenConfiguration())
        return nil
    }

    private static func quote(_ s: String) -> String { "'" + s.replacingOccurrences(of: "'", with: "'\\''") + "'" }
}
