// The AI assistants the user may already have: Claude, ChatGPT and Gemini. Each decides the command bar's tasks through its maker's
// own, unmodified program (Claude Code, Codex, Antigravity), which the service runs out of sight (src/channel/hidden.js); no window
// of theirs has to be open. Installing it and signing in happen out of sight too (AssistantLink), the user signs in on the maker's own page
// in the browser. This app never reads, copies or stores that sign-in.
import AppKit

@MainActor
enum Assistant: String, CaseIterable, Identifiable {
    case claude, codex, gemini
    nonisolated var id: String { rawValue }

    /// Names, not translated.
    var title: String { self == .claude ? "Claude" : self == .codex ? "ChatGPT" : "Gemini" }
    var brand: String? { self == .claude ? "claude-code" : self == .codex ? "openai" : "gemini" }
    /// The program behind it and who makes it, for the line that says what Set up installs.
    var program: String { self == .claude ? "Claude Code" : self == .codex ? "Codex" : "Antigravity" }
    private var command: String { self == .claude ? "claude" : self == .codex ? "codex" : "agy" }
    var installer: String {
        switch self {
        case .claude: return "https://claude.ai/install.sh"
        case .codex: return "https://chatgpt.com/codex/install.sh"
        case .gemini: return "https://antigravity.google/cli/install.sh"
        }
    }
    /// The program's own sign-in. Antigravity has none of its own: it asks when it opens and ends with /quit.
    private var login: String { self == .claude ? " auth login" : self == .codex ? " login" : "" }

    /// The installed command, or nil; the same places src/channel/hidden.js looks in.
    var binary: URL? {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        var places = ["\(home)/.local/bin/\(command)", "/opt/homebrew/bin/\(command)", "/usr/local/bin/\(command)"]
        if self == .claude { places.append("\(home)/.claude/local/claude") }
        if self == .codex { places += Self.codexInApps(home) }
        // Then where Node's version managers and package installers put it, nvm's newest Node first.
        let nvm = "\(home)/.nvm/versions/node"
        let versions = ((try? FileManager.default.contentsOfDirectory(atPath: nvm)) ?? []).sorted { $0.compare($1, options: .numeric) == .orderedDescending }
        places += (versions.map { "\(nvm)/\($0)/bin" } + [".volta/bin", ".npm-global/bin", ".bun/bin", ".asdf/shims", ".local/share/mise/shims"].map { "\(home)/\($0)" })
            .map { "\($0)/\(command)" }
        return places.first { FileManager.default.isExecutableFile(atPath: $0) }.map(URL.init(fileURLWithPath:))
    }

    /// Codex inside OpenAI's app. Its place there has changed before, so every folder of Resources whose name speaks of it is looked into
    /// as well (the same as inApps in src/channel/codex-hidden.js).
    private static func codexInApps(_ home: String) -> [String] {
        ["/Applications", "\(home)/Applications"].flatMap { ["\($0)/ChatGPT.app", "\($0)/Codex.app"] }.flatMap { app -> [String] in
            let res = "\(app)/Contents/Resources"
            let named = ((try? FileManager.default.contentsOfDirectory(atPath: res)) ?? [])
                .filter { $0.localizedCaseInsensitiveContains("codex") && !$0.contains(".") && $0 != "codex" }.sorted()
            return ["\(res)/codex-cli/bin/codex"] + named.flatMap { ["\(res)/\($0)/bin/codex", "\(res)/\($0)/codex"] } + ["\(res)/codex"]
        }
    }

    private var clients: [String] { self == .claude ? ["claude"] : self == .codex ? ["chatgpt", "codex"] : ["gemini", "antigravity"] }

    /// Whether its session is attached to the service.
    func attached(_ decider: DeciderStatus?) -> Bool {
        decider?.bridges.contains { b in clients.contains { b.client.lowercased().contains($0) } } ?? false
    }

    static func anyAttached(_ decider: DeciderStatus?) -> Bool { allCases.contains { $0.attached(decider) } }

    private static var url: URL { URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)/agent/connect")! }
    private var body: String { "{\"agent\":\"\(rawValue)\"}" }

    private static func post(_ body: String) async -> String? {
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = Data(body.utf8)
        guard let (data, _) = try? await URLSession.shared.data(for: req) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["state"] as? String
    }

    /// Has the service start its session: what became of it ("starting", "ready", "signin", "missing", "error"), or nil without a service.
    func begin() async -> String? { await Self.post(body) }

    /// None of them decides any more. The person stays signed in to the maker's program.
    static func leave() async { _ = await post("{\"agent\":\"\"}") }

    /// The way round when a program does not work out of sight: the maker's installer and sign-in in a Terminal window. Returns why it could not, or nil.
    func useTerminal() -> String? { setUp(then: Self.url) }

    private func setUp(then url: URL) -> String? {
        let dir = StateDir.url.appendingPathComponent("assistants"), file = dir.appendingPathComponent("Connect \(title).command")
        let run = binary.map { Self.quote($0.path) } ?? "\"$HOME/.local/bin/\(command)\""
        let install = binary != nil ? "" : """
        print \(Self.quote(String(ui: "Installing \(program), from its maker…")))"\\n"
        curl -fsSL \(installer) | \(self == .codex ? "CODEX_NON_INTERACTIVE=1 sh" : "bash") || exit 1

        """
        let hint = self == .gemini ? "print \(Self.quote(String(ui: "Sign in with Google. When it greets you, type /quit and press Return.")))\"\\n\"\n" : ""
        let text = """
        #!/bin/zsh
        # Written by Jarvis: \(program)'s own installer and sign-in, then its session starts out of sight.
        clear
        \(install)\(hint)\(run)\(login) || exit 1
        curl -s -o /dev/null -X POST -H 'content-type: application/json' -d \(Self.quote(body)) \(Self.quote(url.absoluteString))
        print "\\n"\(Self.quote(String(ui: "\(title) is ready. You can close this window.")))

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
