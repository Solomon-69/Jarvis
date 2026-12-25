// Start Claude: the user's own, unmodified Claude Code decides the command bar's tasks. The service runs it out of sight
// (src/channel/claude-hidden.js). Terminal opens only when it is signed out, with Claude Code's own `claude auth login`:
// the user signs in there. This app never reads, copies or stores that sign-in.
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

    /// Has the service start the session, or opens the sign-in in Terminal; returns why it could not, or nil.
    static func start() async -> String? {
        guard let claude = binary else { return String(ui: "Claude Code is not installed on this Mac yet.") }
        let url = URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)/agent/claude")!
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = Data(#"{"on":true}"#.utf8)
        guard let (data, _) = try? await URLSession.shared.data(for: req),
              let state = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["claude"] as? String else {
            return String(ui: "The service is not running yet. Try again in a moment.")
        }
        guard state == "signin" else { return state == "error" ? String(ui: "Claude did not start. Try again.") : nil }
        return signIn(claude, then: url)
    }

    private static func signIn(_ claude: URL, then url: URL) -> String? {
        let dir = StateDir.url.appendingPathComponent("claude"), file = dir.appendingPathComponent("Sign in to Claude.command")
        let text = """
        #!/bin/zsh
        # Written by Cielito (Start Claude): Claude Code's own sign-in, then the session starts out of sight.
        clear
        \(quote(claude.path)) auth login || exit 1
        curl -s -o /dev/null -X POST -H 'content-type: application/json' -d '{"on":true}' \(quote(url.absoluteString))
        print "\\n"\(quote(String(ui: "Claude is ready. You can close this window.")))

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
