// The skills the agent can use on this Mac, read from the local service: GET /skills (no text) and GET /skills/<id>
// (with text), src/agent/skills-http.js.
import Foundation

struct SkillList: Decodable { let skills: [SkillInfo]; let playbookDir: String? }

/// One skill as Settings > Skills lists it; `body` is read only when the skill is opened (SkillDetailSheet).
struct SkillInfo: Decodable, Identifiable, Equatable {
    let id: String
    let name: String
    let description: String
    /// local (the user's own playbook) or builtin.
    let source: String
    let triggers: [String]
    let overridden: Bool
    let chars: Int
    var body: String?
}

struct SkillsClient {
    let base: URL

    func list() async throws -> SkillList { try await get("skills") }

    func skill(_ id: String) async throws -> SkillInfo {
        // One path segment: `/` and `:` are escaped too, so an id like `local:a/b` stays one segment.
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
        return try await get("skills/\(id.addingPercentEncoding(withAllowedCharacters: allowed) ?? id)")
    }

    private struct Failure: LocalizedError { let errorDescription: String? }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        let root = base.absoluteString.replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        guard let url = URL(string: "\(root)/\(path)") else { throw URLError(.badURL) }
        // The service takes a second to start with the app: ask again for a while before saying so.
        var answer = try? await URLSession.shared.data(from: url)
        for _ in 0..<16 where answer == nil {
            try await Task.sleep(for: .milliseconds(500))
            answer = try? await URLSession.shared.data(from: url)
        }
        guard let (data, resp) = answer else {
            throw Failure(errorDescription: String(ui: "Open Skydive is still starting up. Please try again in a moment."))
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        guard (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw Failure(errorDescription: String(ui: "The service did not answer."))
        }
        return try decoder.decode(T.self, from: data)
    }
}
