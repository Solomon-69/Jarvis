// Early voice actions (src/agent/early.js): every partial text of a voice take goes to POST /agent/early, so an
// "open <app>" at its head starts while the user is still speaking. Each utterance has its own key (a new one
// after every utterance delivered), so the next sentence is a new command, not a change of mind. The final
// text of an utterance is posted and answered before the take is checked and sent, so a take that changed its
// mind has had its first action undone by then. A take discarded with Esc takes its action back.
import Foundation

extension AgentClient {
    /// The take's text so far, or `drop`. Returns the app the service opened for it, if any.
    @discardableResult
    func early(_ take: String, _ text: String?, drop: Bool = false, first: Bool = true, final: Bool = false, quiet: Bool = false, timeout: TimeInterval = 3) async -> String? {
        var body: [String: Any] = ["take": take, "drop": drop, "first": first, "final": final, "quiet": quiet, "speak": await MainActor.run { AppSettings.shared.speakReplies }]
        if let text { body["text"] = text }
        guard let (status, json) = try? await post("agent/early", body, timeout: timeout), (200..<300).contains(status) else { return nil }
        return json["app"] as? String
    }
}

@MainActor
final class EarlyVoice {
    /// Longer than anybody asks in one breath: dictated words.
    private static let headChars = 700
    /// Said right after the name, so it is meant for Jarvis.
    var first = true
    private var take = UUID().uuidString
    private var segment = 0
    private struct Words: Equatable { var text = "", quiet = false }
    private var sent = Words()
    private var pending: Words?
    private var posting: Task<Void, Never>?

    private var key: String { "\(take)-\(segment)" }

    func newTake() {
        take = UUID().uuidString
        segment = 0
        sent = Words()
        pending = nil
    }

    /// A partial: posted when it changed, or when the voice fell quiet after it (`quiet`); while a post is out, only the newest waits.
    func heard(_ text: String, quiet: Bool = false, client: AgentClient) {
        let words = Words(text: text.trimmingCharacters(in: .whitespacesAndNewlines), quiet: quiet)
        guard !words.text.isEmpty, words.text.count <= Self.headChars, words.text != sent.text || (quiet && !sent.quiet) else { return }
        if posting != nil { pending = words; return }
        post(words, client: client)
    }

    private func post(_ words: Words, client: AgentClient) {
        sent = words
        let key = key, meant = first
        posting = Task {
            await client.early(key, words.text, first: meant, quiet: words.quiet)
            posting = nil
            if let next = pending { pending = nil; if next != sent { post(next, client: client) } }
        }
    }

    /// The utterance is over: returns the call that posts its final text, to await before it is checked and
    /// sent; the next utterance gets a new key.
    func settle(_ text: String, client: AgentClient) -> @MainActor () async -> Void {
        let key = key, before = posting, meant = first
        segment += 1
        sent = Words()
        pending = nil
        return { await before?.value; await client.early(key, text, first: meant, final: true) }
    }

    /// The take was discarded: its action is taken back.
    func drop(client: AgentClient) {
        let key = key, before = posting
        pending = nil
        Task { await before?.value; await client.early(key, nil, drop: true) }
    }
}
