// Connecting Claude, ChatGPT or Gemini, all of it out of sight but the sign-in: finds the maker's program or installs it with the maker's own
// installer, starts the maker's own sign-in in the browser, starts its session and asks it one small question. Every step can be seen, has
// a time limit and can be cancelled; what goes wrong is said in plain words with one button to try again. The sign-in belongs to that
// program: this app never sees, reads or keeps it.
import AppKit

@MainActor
final class AssistantLink: ObservableObject {
    enum Step: Int, CaseIterable { case find, install, signIn, start, test }
    enum Trouble: Equatable { case offline, install, closed, late, account, limit, start, test }
    enum State: Equatable { case idle, at(Step), connected, failed(Step, Trouble) }

    /// What it works with; other ones in tests.
    struct Ways {
        var program: @MainActor () -> URL?
        var installer: URL
        var online: () async -> Bool
        /// Has the service start its session; false when it could not.
        var start: @MainActor () async -> Bool
        var attached: @MainActor () async -> Bool
        var stop: @MainActor () async -> Void = {}
    }

    let assistant: Assistant
    @Published private(set) var state = State.idle
    /// Installed in this go, so that its line stays ticked.
    @Published private(set) var installed = false
    /// The maker's sign-in page, when the program told its address.
    @Published private(set) var page: URL?
    /// The program waits for a code from that page.
    @Published private(set) var wantsCode = false
    /// What the program itself said when a step went wrong: its last line, shown and not kept.
    @Published private(set) var said: String?
    private let ways: Ways
    private var work: Task<Void, Never>?, current: AssistantRun?

    private static var all: [Assistant: AssistantLink] = [:]
    /// One for each AI, the same in onboarding and in Settings.
    static func of(_ a: Assistant) -> AssistantLink { all[a] ?? { let l = AssistantLink(a, ways: .real(a)); all[a] = l; return l }() }

    init(_ assistant: Assistant, ways: Ways) { (self.assistant, self.ways) = (assistant, ways) }

    var isBusy: Bool { if case .at = state { return true }; return false }

    /// Begins, or begins again where it stopped: what is there already is found at once.
    func connect() {
        guard !isBusy else { return }
        (installed, page, wantsCode, said, state) = (false, nil, false, nil, .at(.find))
        work = Task { await go() }
    }

    func cancel() {
        work?.cancel(); current?.cancel()
        (work, current, page, wantsCode, state) = (nil, nil, nil, false, .idle)
    }

    /// Jarvis no longer uses it. The person stays signed in to the maker's program, which may be their own.
    func disconnect() { cancel(); Task { await ways.stop() } }

    func openPage() { if let page { NSWorkspace.shared.open(page) } }
    func send(code: String) { let c = code.trimmingCharacters(in: .whitespacesAndNewlines); if !c.isEmpty { current?.say(c); wantsCode = false } }

    // MARK: the steps

    private func go() async {
        // One that is too old for Jarvis, or that does not even run, is as good as none: its maker's newest is put beside it and found first.
        var fits = false
        if let there = ways.program() { fits = await usable(there) }
        guard !Task.isCancelled else { return }
        if !fits {
            guard await ways.online() else { return fail(.find, .offline) }
            state = .at(.install)
            guard await install() else { return }
            installed = true
        }
        guard let program = ways.program(), !Task.isCancelled else { return fail(.install, .install) }
        state = .at(.signIn)
        if await signedIn(program) != true {
            guard await ways.online() else { return fail(.signIn, .offline) }
            guard await signIn(program) else { return }
        }
        (page, wantsCode, state) = (nil, false, .at(.start))
        guard await ways.start() else { return fail(.start, .start) }
        for _ in 0..<60 where !Task.isCancelled { if await ways.attached() { break }; try? await Task.sleep(for: .milliseconds(500)) }
        guard !Task.isCancelled else { return }
        guard await ways.attached() else { return fail(.start, await ways.online() ? .start : .offline) }
        state = .at(.test)
        await test(program)
    }

    private func fail(_ step: Step, _ why: Trouble) {
        guard !Task.isCancelled else { return }
        (current, page, wantsCode, state) = (nil, nil, false, .failed(step, why))
    }

    private func run(_ program: URL, _ arguments: [String], limit: TimeInterval, environment: [String: String] = [:], terminal: Bool = false, asks: Bool = false, heard: @escaping @MainActor (String) -> Void = { _ in }) async -> AssistantRun.Result {
        let r = AssistantRun(program, arguments, environment: environment, terminal: terminal, asks: asks)
        current = r
        return await r.run(limit: limit) { text in Task { @MainActor in heard(text) } }
    }

    /// The maker's installer is fetched first and run after, so that a line cut half way never runs.
    private func install() async -> Bool {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("jarvis-\(UUID().uuidString).sh")
        defer { try? FileManager.default.removeItem(at: file) }
        let got = await run(URL(fileURLWithPath: "/usr/bin/curl"), ["-fsSL", "--proto", ways.installer.isFileURL ? "=file" : "=https", "--max-time", "60", "-o", file.path, ways.installer.absoluteString], limit: 70)
        guard got.ok else { let online = await ways.online(); fail(.install, online ? .install : .offline); return false }
        let done = await run(URL(fileURLWithPath: assistant == .codex ? "/bin/sh" : "/bin/bash"), [file.path], limit: 600, environment: ["CODEX_NON_INTERACTIVE": "1", "CI": "1"])
        guard done.ok, ways.program() != nil else { said = Self.lastLine(done.text); let online = await ways.online(); fail(.install, online ? .install : .offline); return false }
        return true
    }

    /// Whether this copy of the program runs and knows what Jarvis asks of it.
    private func usable(_ program: URL) async -> Bool {
        let r = await run(program, assistant.fitCommand, limit: 45)
        return r.timedOut || (r.ok && assistant.fits(r.text)) // a slow Mac is no reason to install anything
    }

    /// The last line of what it printed, for the person to read; without addresses.
    static func lastLine(_ text: String) -> String? {
        let line = text.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.last { $0.count > 3 && !$0.contains("://") }
        return line.map { String($0.prefix(160)) }
    }

    /// nil: the program does not say.
    private func signedIn(_ program: URL) async -> Bool? {
        let r = await run(program, assistant.statusCommand, limit: 20)
        if r.timedOut || r.cancelled { return nil }
        if r.text.range(of: #""loggedIn"\s*:\s*false|not (?:logged|signed) in|logged out"#, options: [.regularExpression, .caseInsensitive]) != nil { return false }
        return r.code == 0
    }

    private func signIn(_ program: URL) async -> Bool {
        let r = await run(program, assistant.loginCommand, limit: 600, terminal: assistant == .gemini, asks: true) { [weak self] text in self?.read(text) }
        guard !Task.isCancelled else { return false }
        if let why = Self.trouble(in: r.text) { fail(.signIn, why); return false }
        if r.timedOut { fail(.signIn, .late); return false }
        if await signedIn(program) ?? r.ok { return true }
        let online = await ways.online()
        fail(.signIn, online ? .closed : .offline)
        return false
    }

    /// The address of the sign-in page, and whether a code is asked for.
    private func read(_ text: String) {
        guard state == .at(.signIn) else { return }
        if page == nil, let r = text.range(of: #"https://[^\s"'<>]{12,}"#, options: .regularExpression), let url = URL(string: String(text[r])) { page = url }
        if text.range(of: #"(?:paste|enter)[^\n]{0,40}\bcode\b[^\n]{0,40}[:>?]\s*$"#, options: [.regularExpression, .caseInsensitive]) != nil { wantsCode = true }
    }

    /// One question to the maker's program: only an answer shows that the account may be used.
    private func test(_ program: URL) async {
        let r = await run(program, assistant.testCommand, limit: 90)
        guard !Task.isCancelled else { return }
        if r.ok, r.text.range(of: "ready", options: .caseInsensitive) != nil { current = nil; state = .connected; return }
        said = Self.lastLine(r.text)
        let online = await ways.online()
        fail(.test, online ? Self.trouble(in: r.text) ?? .test : .offline)
    }

    /// What the program says when the account cannot be used.
    static func trouble(in text: String) -> Trouble? {
        func says(_ re: String) -> Bool { text.range(of: re, options: [.regularExpression, .caseInsensitive]) != nil }
        if says(#"(?:usage|rate|session|weekly|daily|hour)[- ]?(?:\w+ )?limit|limit reached|quota|too many requests|resource.?exhausted|\b429\b"#) { return .limit }
        if says(#"(?:no|without|need|requires?|upgrade)[^\n]{0,40}(?:subscription|paid|\bpro\b|\bmax\b|plan)|credit balance|not (?:eligible|entitled|available (?:for|in) your)|does not have access|free plan"#) { return .account }
        if says(#"could not resolve|enotfound|econnrefused|network (?:error|is unreachable)|unable to connect"#) { return .offline }
        return nil
    }
}

extension Assistant {
    var statusCommand: [String] { self == .claude ? ["auth", "status"] : self == .codex ? ["login", "status"] : ["login", "--status"] }
    /// Shows whether the installed copy is new enough. Codex has to know the way in which Jarvis talks to it.
    var fitCommand: [String] { self == .codex ? ["app-server", "--help"] : ["--version"] }
    /// Claude Code before 2.1.200 lacks its sign-in check, its effort setting or the newest models.
    func fits(_ text: String) -> Bool {
        guard self == .claude else { return true }
        guard let r = text.range(of: #"\d+\.\d+\.\d+"#, options: .regularExpression) else { return true }
        return String(text[r]).compare("2.1.200", options: .numeric) != .orderedAscending
    }
    var loginCommand: [String] { self == .claude ? ["auth", "login"] : ["login"] }
    var testCommand: [String] {
        let ask = "Answer with the one word: ready"
        return self == .claude ? ["-p", ask, "--model", "haiku"] : self == .codex ? ["exec", "--skip-git-repo-check", ask] : ["-p", ask]
    }
}
