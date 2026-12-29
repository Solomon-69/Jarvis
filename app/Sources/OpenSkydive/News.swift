// What changed in each version, newest first: docs/product/news.json, shipped with the service, which answers "what's new?" from the same list.
import Foundation

struct News: Decodable, Identifiable {
    let version: String, line: String, changes: [String]
    var id: String { version }

    static let all: [News] = {
        guard let url = Bundle.main.resourceURL?.appendingPathComponent("service/docs/product/news.json"), let data = try? Data(contentsOf: url) else { return [] }
        return (try? JSONDecoder().decode([News].self, from: data)) ?? []
    }()

    /// The running version's.
    static var mine: News? { all.first { $0.version == AppVersion.current } ?? all.first }

    /// The first change a release's notes on GitHub name, as one plain sentence.
    static func firstLine(of notes: String) -> String? {
        let lines = notes.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }
        guard let line = lines.first(where: { $0.hasPrefix("- ") || $0.hasPrefix("* ") }) else { return nil }
        let said = line.dropFirst(2).replacingOccurrences(of: "[*`_]", with: "", options: .regularExpression)
        let first = said.range(of: ". ").map { String(said[..<$0.lowerBound]) + "." } ?? said
        return first.isEmpty ? nil : first
    }
}
