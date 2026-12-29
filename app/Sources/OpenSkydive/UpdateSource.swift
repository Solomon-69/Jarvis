// Where updates come from: the releases of Solomon-69/Jarvis on GitHub, with their number, app and checksum.
import CryptoKit
import Foundation

enum UpdateSource {
    struct Release { let version: String; let app: URL; let sums: URL; var news: String?; var page: URL { AppVersion.page(of: version) } }

    private static let github = URL(string: "https://api.github.com/repos/Solomon-69/Jarvis/releases/latest")!
    /// `--update-from <url>` answers in GitHub's place, for the check of the whole way; the developer's signature is asked for all the same.
    private static let feed: URL = {
        guard let i = CommandLine.arguments.firstIndex(of: "--update-from"), i + 1 < CommandLine.arguments.count else { return github }
        return URL(string: CommandLine.arguments[i + 1]) ?? github
    }()

    private struct Answer: Decodable {
        struct Asset: Decodable { let name: String; let browser_download_url: URL }
        let tag_name: String
        let body: String?
        let assets: [Asset]
    }

    static func latest() async throws -> Release {
        let answer = try JSONDecoder().decode(Answer.self, from: try await data(feed))
        func file(_ name: String) -> URL? {
            answer.assets.first { $0.name == name && [feed == github ? "github.com" : feed.host].contains($0.browser_download_url.host) }?.browser_download_url
        }
        guard let app = file("Jarvis.zip"), let sums = file("SHA256SUMS") else { throw UpdateFault.offline }
        return Release(version: answer.tag_name.hasPrefix("v") ? String(answer.tag_name.dropFirst()) : answer.tag_name, app: app, sums: sums, news: answer.body.flatMap(News.firstLine))
    }

    /// Compares part by part as numbers: 1.0.1200 is newer than 1.0.999. Words are never newer.
    static func isNewer(_ a: String, than b: String) -> Bool {
        let parts = { (s: String) in s.split(separator: ".", omittingEmptySubsequences: false).map { Int($0) } }
        let x = parts(a), y = parts(b)
        guard !x.contains(nil), !y.contains(nil) else { return false }
        for i in 0..<max(x.count, y.count) {
            let l = i < x.count ? x[i]! : 0, r = i < y.count ? y[i]! : 0
            if l != r { return l > r }
        }
        return false
    }

    /// The app's zip in `folder`, once its checksum is the one the release names.
    static func download(_ release: Release, to folder: URL) async throws -> URL {
        let sums = String(decoding: try await data(release.sums), as: UTF8.self)
        guard let line = sums.split(separator: "\n").first(where: { $0.hasSuffix("Jarvis.zip") }),
              let wanted = line.split(separator: " ").first else { throw UpdateFault.damaged }
        let (file, answer) = try await URLSession.shared.download(from: release.app)
        guard (answer as? HTTPURLResponse)?.statusCode == 200 else { throw UpdateFault.offline }
        let zip = folder.appendingPathComponent("Jarvis.zip")
        try FileManager.default.moveItem(at: file, to: zip)
        let sum = SHA256.hash(data: try Data(contentsOf: zip, options: .mappedIfSafe)).map { String(format: "%02x", $0) }.joined()
        guard sum == wanted.lowercased() else { throw UpdateFault.damaged }
        return zip
    }

    private static func data(_ url: URL) async throws -> Data {
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.setValue("Jarvis", forHTTPHeaderField: "User-Agent")
        let (data, answer) = try await URLSession.shared.data(for: request)
        guard (answer as? HTTPURLResponse)?.statusCode == 200 else { throw UpdateFault.offline }
        return data
    }
}
