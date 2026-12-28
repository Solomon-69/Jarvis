// What each step of connecting an AI says (AssistantLink), and what to do when one goes wrong: plain words, and one thing to press.
import Foundation

extension Assistant {
    /// The account it takes, named before the person begins.
    var account: String {
        switch self {
        case .claude: return String(ui: "You need a paid Claude plan: Pro, Max, Team or Enterprise.")
        case .codex: return String(ui: "You need a ChatGPT account. A paid plan allows more tasks.")
        case .gemini: return String(ui: "You need a Google account. A free one works.")
        }
    }
    var maker: String { self == .claude ? "Anthropic" : self == .codex ? "OpenAI" : "Google" }
}

@MainActor
extension AssistantLink {
    /// The line of a step: what is to come, what goes on, what is done.
    func words(_ step: Step) -> String {
        let a = assistant, there = isDone(step)
        switch step {
        case .find, .install:
            if there { return installed ? String(ui: "\(a.program) is installed") : String(ui: "\(a.program) is on this Mac") }
            if state == .at(.install) { return loaded > 0 ? String(ui: "Installing \(a.program) from \(a.maker)… \(loaded) MB") : String(ui: "Installing \(a.program) from \(a.maker)…") }
            return state == .at(.find) ? String(ui: "Looking for \(a.program)…") : String(ui: "Get \(a.program) from \(a.maker)")
        case .signIn:
            if there { return String(ui: "You are signed in") }
            return state == .at(.signIn) ? String(ui: "Waiting for your sign-in in the browser…") : String(ui: "Sign in with your own account")
        case .start: return there ? String(ui: "\(a.title) is connected") : state == .at(.start) ? String(ui: "Connecting…") : String(ui: "Connect it to Jarvis")
        case .test: return there ? String(ui: "It answered a test question") : state == .at(.test) ? String(ui: "Asking it a test question…") : String(ui: "Ask it a test question")
        }
    }

    /// The steps that are shown: finding and installing are one line.
    static let shown: [Step] = [.install, .signIn, .start, .test]

    func isDone(_ step: Step) -> Bool {
        switch state {
        case .connected: return true
        case .at(let now), .failed(let now, _): return now.rawValue > step.rawValue
        case .idle: return false
        }
    }
    func isNow(_ step: Step) -> Bool { state == .at(step) || (step == .install && state == .at(.find)) }
    func isWrong(_ step: Step) -> Bool { if case .failed(let at, _) = state { return at == step || (step == .install && at == .find) }; return false }

    /// What went wrong and what helps, or nil.
    var trouble: String? {
        guard case .failed(_, let why) = state else { return nil }
        guard let said, why == .test || why == .install else { return advice(why) }
        return "\(advice(why)) (\(assistant.program): \(said))"
    }

    private func advice(_ why: Trouble) -> String {
        let a = assistant
        switch why {
        case .offline: return String(ui: "This Mac has no internet. Connect to Wi-Fi, then try again.")
        case .install: return String(ui: "\(a.program) could not be installed. Its maker's site may be busy. Try again in a minute.")
        case .closed: return String(ui: "The sign-in was not finished. Try again, and stay on the page until it says that you are signed in.")
        case .late: return String(ui: "The sign-in took longer than ten minutes, so it was stopped. Try again when you are ready.")
        case .account:
            switch a {
            case .claude: return String(ui: "This Claude account has no paid plan. Sign in with one that has Pro, Max, Team or Enterprise.")
            case .codex: return String(ui: "This ChatGPT account may not use Codex. Sign in with another one.")
            case .gemini: return String(ui: "This Google account may not use \(a.program). Sign in with another one.")
            }
        case .limit: return String(ui: "You are signed in, but your \(a.title) plan has reached its limit for now. Try again later, or choose another AI.")
        case .start: return String(ui: "\(a.title) is signed in, but it did not start. Try again.")
        case .test: return String(ui: "\(a.title) did not answer the test question. Try again.")
        }
    }
}

extension AssistantLink.Ways {
    @MainActor static func real(_ a: Assistant) -> Self {
        Self(program: { a.binary }, installer: URL(string: a.installer)!, online: Online.check,
             start: { await a.begin().map { $0 != "error" } ?? false },
             attached: {
                 let url = URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)/health")!
                 guard let (data, _) = try? await URLSession.shared.data(from: url), let h = try? JSONDecoder().decode(ServiceHealth.self, from: data) else { return false }
                 return a.attached(h.decider)
             },
             stop: { await Assistant.leave() })
    }
}

/// Whether the internet can be reached, asked of Apple's own page for that.
enum Online {
    @Sendable static func check() async -> Bool {
        var r = URLRequest(url: URL(string: "https://captive.apple.com/hotspot-detect.html")!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 6)
        r.httpMethod = "GET"
        guard let (data, _) = try? await URLSession.shared.data(for: r) else { return false }
        return String(decoding: data, as: UTF8.self).contains("Success")
    }
}
