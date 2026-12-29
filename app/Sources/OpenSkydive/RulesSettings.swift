// Settings > Rules: what the user asked Jarvis to keep to (src/agent/native-tools/remember.js). Every line can be changed where it stands or
// deleted, and a new one written at the end. Each change is kept at once; the list comes back from the file, so what stands here is what is kept.
import SwiftUI

struct RulesSettings: View {
    let base: URL
    @State private var rules: [String] = []
    @State private var new = ""
    @State private var error: String?
    @State private var savedAt: Date?
    @State private var gone: [String]?

    private var client: RulesClient { RulesClient(base: base) }

    var body: some View {
        SettingsPage(pane: .rules) {
            Section {
                ForEach(Array(rules.enumerated()), id: \.element) { i, rule in
                    RuleRow(text: rule) { changed(i, to: $0) } delete: { changed(i, to: "") }
                }
                HStack {
                    TextField("New rule", text: $new, prompt: Text("For example: use Apple Mail for email"), axis: .vertical)
                        .labelsHidden().textFieldStyle(.plain).lineLimit(1...4).onSubmit(add)
                    Button("Save", action: add).disabled(trimmed(new).isEmpty)
                }
            } footer: {
                HStack {
                    Text("Or just say it: \u{201C}From now on, always \u{2026}\u{201D}")
                    Spacer()
                    if let gone { Button("Undo") { send(gone) }.buttonStyle(.link) }
                    if savedAt != nil { Label("Saved", systemImage: "checkmark").foregroundStyle(.green).transition(.opacity) }
                }
                .font(.caption).foregroundStyle(.secondary)
            }
            if let error { Section { Text(error).foregroundStyle(.orange).font(.caption) } }
        }
        .task { await watch() }
    }

    private func trimmed(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func add() {
        guard !trimmed(new).isEmpty else { return }
        send(rules + [trimmed(new)]) { new = "" }
    }

    /// Empty words delete the line; it can be brought back until the next change.
    private func changed(_ i: Int, to text: String) {
        guard rules.indices.contains(i), trimmed(text) != rules[i] else { return }
        let before = rules
        let next = trimmed(text).isEmpty ? rules.enumerated().filter { $0.offset != i }.map(\.element) : rules.enumerated().map { $0.offset == i ? trimmed(text) : $0.element }
        send(next) { gone = next.count < before.count ? before : nil }
    }

    private func send(_ next: [String], then: @escaping () -> Void = {}) {
        Task {
            do {
                rules = try await client.save(next)
                (error, gone) = (nil, nil)
                then()
                withAnimation { savedAt = Date() }
                try? await Task.sleep(for: .seconds(2))
                if let at = savedAt, Date().timeIntervalSince(at) >= 1.9 { withAnimation { savedAt = nil } }
            } catch { self.error = error.localizedDescription }
        }
    }

    /// A rule said aloud while the page is open appears by itself.
    private func watch() async {
        while !Task.isCancelled {
            if let now = try? await client.list(), now != rules { withAnimation { rules = now } }
            try? await Task.sleep(for: .seconds(1.5))
        }
    }
}

private struct RuleRow: View {
    let text: String, change: (String) -> Void, delete: () -> Void
    @State private var draft = ""
    @FocusState private var typing: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            TextField("Rule", text: $draft, axis: .vertical).labelsHidden().textFieldStyle(.plain).lineLimit(1...6).focused($typing)
                .onSubmit { change(draft) }
                .onChange(of: typing) { if !typing { change(draft) } }
            Button(action: delete) { Image(systemName: "trash").foregroundStyle(.secondary) }
                .buttonStyle(.plain).help("Delete").accessibilityLabel("Delete")
        }
        .onAppear { draft = text }
        .onChange(of: text) { draft = text }
    }
}

struct RulesClient {
    struct Answer: Decodable { let rules: [String]?, error: String? }
    struct Refused: LocalizedError { let why: String; var errorDescription: String? { why } }
    let base: URL

    func list() async throws -> [String] { try await ask(URLRequest(url: url, timeoutInterval: 3)) }

    func save(_ rules: [String]) async throws -> [String] {
        var req = URLRequest(url: url, timeoutInterval: 5)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try JSONEncoder().encode(["rules": rules])
        return try await ask(req)
    }

    private var url: URL { base.appendingPathComponent("agent/rules") }
    private func ask(_ req: URLRequest) async throws -> [String] {
        let answer = try JSONDecoder().decode(Answer.self, from: try await URLSession.shared.data(for: req).0)
        guard let rules = answer.rules else { throw Refused(why: answer.error ?? String(ui: "It could not be saved.")) }
        return rules
    }
}
