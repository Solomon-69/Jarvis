// The natural spoken voices (src/voice/natural.js): one download, made on this Mac. A row above the voice list says whether they
// are here, downloads them with progress, and takes them away again. Until then the same voices speak with macOS's own.
import SwiftUI

@MainActor
final class NaturalVoices: ObservableObject {
    static let shared = NaturalVoices()
    struct State: Decodable, Equatable {
        var supported: Bool
        var installed: Bool
        var size: Int
        var state: String
        var progress: Double
        var error: String?
    }
    @Published private(set) var state: State?
    private var poll: Task<Void, Never>?

    func send(_ action: String = "") {
        Task { await ask(action) }
    }

    private func ask(_ action: String) async {
        var req = URLRequest(url: URL(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)/voice/natural\(action.isEmpty ? "" : "/\(action)")")!)
        if !action.isEmpty {
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "content-type")
            req.httpBody = Data("{}".utf8)
        }
        if let (data, _) = try? await URLSession.shared.data(for: req), let next = try? JSONDecoder().decode(State.self, from: data) { state = next }
        guard state == nil || state?.state == "downloading", poll == nil else { return }
        poll = Task { [weak self] in
            try? await Task.sleep(for: .seconds(1))
            self?.poll = nil
            await self?.ask("")
        }
    }
}

struct NaturalVoicesRow: View {
    @ObservedObject private var voices = NaturalVoices.shared

    var body: some View {
        Group {
            if let s = voices.state, s.supported { row(s) } else { Text("Natural voices").foregroundStyle(.secondary) }
        }
        .onAppear { voices.send() }
    }

    private func row(_ s: NaturalVoices.State) -> some View {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Natural voices")
                    Text(s.installed ? String(ui: "Every voice below sounds like a person, and is made on this Mac.") : String(ui: "One download makes every voice below sound like a person. 129 MB."))
                        .font(.caption).foregroundStyle(.secondary)
                    if let error = s.error { Text(localizedLookup(error)).font(.caption).foregroundStyle(.red) }
                }
                Spacer()
                if s.state == "downloading" {
                    ProgressView(value: s.progress).frame(width: 70)
                    Button("Stop") { voices.send("cancel") }
                } else if s.installed {
                    Label("On", systemImage: "checkmark.circle.fill").foregroundStyle(OnbStatus.green)
                        .contextMenu { Button("Delete from this Mac", role: .destructive) { voices.send("remove") } }
                } else {
                    Button("Download") { voices.send("install") }
                }
            }
    }
}
