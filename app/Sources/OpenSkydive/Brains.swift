// The brains on this Mac, from the service (/brains, src/brains/): the suggested models, the ones the user found by
// searching Hugging Face, their downloads and the one in use. The welcome pages, Settings > Model and the Agent menu share it.
import SwiftUI

struct Brain: Decodable, Identifiable, Equatable {
    var id: String
    var name: String
    var maker: String
    var repo: String
    var detail: String
    var size: Int
    /// 1 to 5, or 0 for a model the user found (not measured).
    var smart: Int
    var fast: Int
    /// "good", "tight" or "no": how it sits in this Mac's memory.
    var fit: String
    var recommended: Bool
    var installed: Bool
    var own: Bool
    var state: String
    var progress: Double
    var error: String?
    /// "loading", "ready", "failed" while it is the one in use.
    var running: String?

    var downloading: Bool { state == "downloading" }
    var gigabytes: String { String(format: size < 10_000_000_000 ? "%.1f GB" : "%.0f GB", Double(size) / 1e9) }
}

struct BrainList: Decodable, Equatable {
    var supported: Bool
    var memory: Int
    var active: String?
    var models: [Brain]
}

struct FoundBrain: Decodable, Identifiable, Equatable {
    var repo: String
    var name: String
    var maker: String
    var downloads: Int
    var id: String { repo }
}

struct FoundFiles: Decodable, Equatable {
    struct File: Decodable, Identifiable, Equatable {
        var file: String
        var size: Int
        var quant: String
        var fit: String
        var id: String { file }
        var gigabytes: String { String(format: "%.1f GB", Double(size) / 1e9) }
    }
    var files: [File]
    var best: String?
}

@MainActor
final class Brains: ObservableObject {
    static let shared = Brains()
    @Published private(set) var list: BrainList?
    @Published private(set) var found: [FoundBrain]?
    @Published private(set) var searching = false
    @Published var problem: String?
    private var poll: Task<Void, Never>?
    private var search: Task<Void, Never>?
    private var waiting: Task<Void, Never>?

    /// Best first, the ones too big for this Mac left out unless they are already here.
    var shown: [Brain] {
        (list?.models ?? []).filter { $0.fit != "no" || $0.installed }.sorted { rank($0) < rank($1) }
    }
    var recommended: Brain? { list?.models.first(where: \.recommended) }
    var installed: [Brain] { list?.models.filter(\.installed) ?? [] }
    var inUse: Brain? { list?.models.first { $0.running == "ready" } }

    private func rank(_ b: Brain) -> Int { (b.recommended ? 0 : 100) + (b.installed ? 0 : 10) + (b.fit == "good" ? 0 : 5) - b.smart }

    private func url(_ path: String, _ query: [String: String] = [:]) -> URL {
        var c = URLComponents(string: "http://127.0.0.1:\(AppSettings.shared.servicePort)/brains\(path)")!
        if !query.isEmpty { c.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) } }
        return c.url!
    }

    func refresh() { Task { await load() } }

    private func load() async {
        guard let (data, _) = try? await URLSession.shared.data(from: url("")), let next = try? JSONDecoder().decode(BrainList.self, from: data) else { return retry() }
        if next != list { list = next }
        follow()
    }

    /// The page can open before the service answers: ask until the first list is here.
    private func retry() {
        guard list == nil, waiting == nil else { return }
        waiting = Task { [weak self] in
            try? await Task.sleep(for: .seconds(1))
            self?.waiting = nil
            await self?.load()
        }
    }

    /// Asks again every second while something downloads or loads.
    private func follow() {
        let busy = list?.models.contains { $0.downloading || $0.running == "loading" } == true
        if busy, poll == nil {
            poll = Task { [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(1))
                    await self?.load()
                }
            }
        } else if !busy { poll?.cancel(); poll = nil }
    }

    func download(_ b: Brain) { act("install", ["id": b.id]) }
    func cancel(_ b: Brain) { act("cancel", ["id": b.id]) }
    func remove(_ b: Brain) { act("remove", ["id": b.id]) }
    func use(_ b: Brain) {
        act("use", ["id": b.id])
        Task { try? await Task.sleep(for: .milliseconds(300)); await load() } // shows "Loading…"
    }
    func add(_ repo: String, _ file: String) { act("add", ["repo": repo, "file": file]) }

    private func act(_ action: String, _ body: [String: String]) {
        problem = nil
        Task {
            var req = URLRequest(url: url("/\(action)"), timeoutInterval: 200)
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "content-type")
            req.httpBody = try? JSONEncoder().encode(body)
            do {
                let (data, response) = try await URLSession.shared.data(for: req)
                if (response as? HTTPURLResponse)?.statusCode != 200 {
                    problem = (try? JSONDecoder().decode([String: String].self, from: data))?["error"].map(localizedLookup) ?? String(ui: "The service refused the request")
                }
            } catch { problem = String(ui: "The Cielito service is not reachable") }
            await load()
        }
    }

    /// Searches a moment after the last keystroke; an empty text goes back to the suggestions.
    func look(for text: String) {
        search?.cancel()
        let q = text.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { found = nil; searching = false; return }
        searching = true
        search = Task {
            try? await Task.sleep(for: .milliseconds(350))
            guard !Task.isCancelled else { return }
            struct Answer: Decodable { var models: [FoundBrain]?; var error: String? }
            let answer = (try? await URLSession.shared.data(from: url("/search", ["q": q]))).flatMap { try? JSONDecoder().decode(Answer.self, from: $0.0) }
            guard !Task.isCancelled else { return }
            found = answer?.models ?? []
            problem = answer?.error.map(localizedLookup)
            searching = false
        }
    }

    func files(_ repo: String) async -> FoundFiles? {
        guard let (data, _) = try? await URLSession.shared.data(from: url("/files", ["repo": repo])) else { return nil }
        return try? JSONDecoder().decode(FoundFiles.self, from: data)
    }
}
