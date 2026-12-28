// Connecting Claude, ChatGPT or Gemini, all of it out of sight but the sign-in: finds the maker's program or installs it with the maker's own
// installer, starts the maker's own sign-in in the browser, starts its session and asks it one small question. A program that is already
// there is asked everything at the same time, the small question too, so that the ticks come within seconds. Every step can be seen, has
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
    /// How much of the program has been loaded so far, in MB, while it is installed.
    @Published private(set) var loaded = 0
    private let ways: Ways
    private var work: Task<Void, Never>?, running: [AssistantRun] = []

    private static var all: [Assistant: AssistantLink] = [:]
    /// One for each AI, the same in onboarding and in Settings.
    static func of(_ a: Assistant) -> AssistantLink { all[a] ?? { let l = AssistantLink(a, ways: .real(a)); all[a] = l; return l }() }

    init(_ assistant: Assistant, ways: Ways) { (self.assistant, self.ways) = (assistant, ways) }

    var isBusy: Bool { if case .at = state { return true }; return false }

    /// Begins, or begins again where it stopped: what is there already is found at once.
    func connect() {
        guard !isBusy else { return }
        (installed, page, wantsCode, said, loaded, state) = (false, nil, false, nil, 0, .at(.find))
        work = Task { await go() }
    }

    func cancel() {
        work?.cancel(); stopAll()
        (work, page, wantsCode, state) = (nil, nil, false, .idle)
    }

    /// Jarvis no longer uses it. The person stays signed in to the maker's program, which may be their own.
    private func stopAll() { running.forEach { $0.cancel() }; running = [] }

    func disconnect() { cancel(); Task { await ways.stop() } }

    func openPage() { if let page { NSWorkspace.shared.open(page) } }
    func send(code: String) { let c = code.trimmingCharacters(in: .whitespacesAndNewlines); if !c.isEmpty { running.last?.say(c); wantsCode = false } }

    // MARK: the steps

    private func go() async {
        // One that is too old for Jarvis, or that does not even run, is as good as none: its maker's newest is put beside it and found first.
        // Everything about it is asked at once. The small question costs the most time, so it is on its way before the rest is known.
        var asked: Task<AssistantRun.Result, Never>?, signed: Task<Bool?, Never>?, fits = false
        if let there = ways.program() {
            asked = Task { await ask(there) }
            signed = Task { await signedIn(there) }
            fits = await usable(there)
        }
        guard !Task.isCancelled else { return }
        if !fits {
            stopAll(); (asked, signed) = (nil, nil)
            guard await ways.online() else { return fail(.find, .offline) }
            state = .at(.install)
            guard await install() else { return }
            installed = true
        }
        guard let program = ways.program(), !Task.isCancelled else { return fail(.install, .install) }
        state = .at(.signIn)
        var known = signed == nil ? await signedIn(program) : await signed?.value
        if known == nil, let asked { known = Self.answered(await asked.value) } // it does not say, but who answers is signed in
        guard !Task.isCancelled else { return }
        if known != true {
            stopAll(); asked = nil
            guard await ways.online() else { return fail(.signIn, .offline) }
            guard await signIn(program) else { return }
        }
        let question = asked ?? Task { await ask(program) }
        (page, wantsCode, state) = (nil, false, .at(.start))
        guard await ways.start() else { return fail(.start, .start) }
        for _ in 0..<300 where !Task.isCancelled { if await ways.attached() { break }; try? await Task.sleep(for: .milliseconds(100)) }
        guard !Task.isCancelled else { return }
        guard await ways.attached() else { return fail(.start, await ways.online() ? .start : .offline) }
        state = .at(.test)
        await test(program, first: await question.value)
    }

    private func fail(_ step: Step, _ why: Trouble) {
        guard !Task.isCancelled else { return }
        stopAll()
        (page, wantsCode, state) = (nil, false, .failed(step, why))
    }

    private func run(_ program: URL, _ arguments: [String], limit: TimeInterval, environment: [String: String] = [:], terminal: Bool = false, asks: Bool = false, heard: @escaping @MainActor (String) -> Void = { _ in }) async -> AssistantRun.Result {
        let r = AssistantRun(program, arguments, environment: environment, terminal: terminal, asks: asks)
        running.append(r)
        defer { running.removeAll { $0 === r } }
        return await r.run(limit: limit) { text in Task { @MainActor in heard(text) } }
    }

    /// The maker's installer is fetched first and run after, so that a line cut half way never runs.
    private func install() async -> Bool {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("jarvis-\(UUID().uuidString).sh")
        defer { try? FileManager.default.removeItem(at: file) }
        let got = await run(URL(fileURLWithPath: "/usr/bin/curl"), ["-fsSL", "--proto", ways.installer.isFileURL ? "=file" : "=https", "--max-time", "60", "-o", file.path, ways.installer.absoluteString], limit: 70)
        guard got.ok else { let online = await ways.online(); fail(.install, online ? .install : .offline); return false }
        let loads = FileManager.default.temporaryDirectory.appendingPathComponent("jarvis-load-\(UUID().uuidString)")
        try? FileManager.default.createDirectory(at: loads, withIntermediateDirectories: true)
        let places = [loads, FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".claude/downloads")]
        let meter = Task { while !Task.isCancelled { loaded = max(loaded, Self.megabytes(in: places)); try? await Task.sleep(for: .milliseconds(400)) } }
        defer { meter.cancel(); try? FileManager.default.removeItem(at: loads) }
        let done = await run(URL(fileURLWithPath: assistant == .codex ? "/bin/sh" : "/bin/bash"), [file.path], limit: 600, environment: ["CODEX_NON_INTERACTIVE": "1", "CI": "1", "TMPDIR": loads.path])
        guard done.ok, ways.program() != nil else { said = Self.lastLine(done.text); let online = await ways.online(); fail(.install, online ? .install : .offline); return false }
        return true
    }

    /// How much lies in these folders by now: the makers' installers say nothing while they load.
    private static func megabytes(in folders: [URL]) -> Int {
        let sizes = folders.flatMap { FileManager.default.enumerator(at: $0, includingPropertiesForKeys: [.fileSizeKey])?.compactMap { ($0 as? URL)?.resourceValuesSize } ?? [] }
        return sizes.reduce(0, +) / 1_000_000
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
        let r = await run(program, assistant.statusCommand, limit: 6)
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
    private func ask(_ program: URL, plain: Bool = false) async -> AssistantRun.Result { await run(program, assistant.testCommand(plain: plain), limit: 90) }
    private static func answered(_ r: AssistantRun.Result) -> Bool { r.ok && r.text.range(of: "ready", options: .caseInsensitive) != nil }

    private func test(_ program: URL, first: AssistantRun.Result) async {
        var r = first
        // Once more, unless it said why: the first question may have gone out a moment too early, or this account lacks the model it named.
        if !Self.answered(r), Self.trouble(in: r.text) == nil, !Task.isCancelled { r = await ask(program, plain: true) }
        guard !Task.isCancelled else { return }
        if Self.answered(r) { state = .connected; return }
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
    /// The small question, with nothing of the person's own setup around it: their plugins and rules made it take 5 s instead of 2 (28 Dec 2026).
    /// `plain`: with the model that the program itself takes.
    func testCommand(plain: Bool) -> [String] {
        let ask = "Answer with the one word: ready"
        switch self {
        case .claude: return ["-p", ask, "--model", "haiku", "--setting-sources", "", "--strict-mcp-config", "--tools", "", "--disable-slash-commands", "--no-session-persistence", "--system-prompt", "Answer briefly."]
        case .codex: return ["exec", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "-c", "model_reasoning_effort=low"] + (plain ? [] : ["-m", "gpt-6.1-terra", "-c", "service_tier=\"priority\""]) + ["plugins", "apps", "hooks", "shell_tool", "unified_exec", "browser_use", "computer_use", "image_generation"].flatMap { ["--disable", $0] } + [ask]
        case .gemini: return ["-p", ask]
        }
    }
}

private extension URL { var resourceValuesSize: Int? { (try? resourceValues(forKeys: [.fileSizeKey]))?.fileSize } }
