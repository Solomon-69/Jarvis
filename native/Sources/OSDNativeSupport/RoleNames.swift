// An app names the parts of its window in the language of the Mac: "bouton", "onglet", "fenêtre standard". Everything that reads a window here looks for
// the English names, so on a French Mac the quick ways (a route in Maps, a list, a dialog) found nothing and waited to the end: 15 s for one route
// (31 Dec 2026). macOS keeps all these names in one file, in every language; with it each one is turned back into its English name.
import Foundation

public struct RoleNames {
    static let file = "/System/Library/Frameworks/ApplicationServices.framework/Versions/A/Frameworks/HIServices.framework/Versions/A/Resources/RoleDescriptions.loctable"
    /// Read once, at the first name that is not English.
    public static let system = RoleNames(tables: load(file))

    private static let source = "English"
    /// The English names of macOS that are nothing else in the code: a window of an English Mac never opens the file.
    private static let plain: Set<String> = [
        "button", "text", "group", "container", "image", "link", "row", "cell", "column", "table", "list", "tab", "menu", "menu item", "menu bar", "menu bar item",
        "standard window", "scroll area", "scroll bar", "text entry area", "text field", "search text field", "secure text field", "checkbox", "radio button", "pop up button",
        "toolbar", "sheet", "dialog", "heading", "splitter", "split group", "outline", "outline row", "table row", "slider", "switch", "tab group", "html content", "editor",
        "close button", "minimize button", "full screen button", "zoom button", "menu button", "combo box", "value indicator", "collection", "section", "generic element", "",
    ]

    private let english: Set<String>
    private let known: [String: [(key: String, name: String)]]

    public init(tables: [String: [String: String]]) {
        let own = tables[Self.source] ?? [:]
        english = Set(own.values.map(Self.same))
        var all: [String: [(key: String, name: String)]] = [:]
        for language in tables.keys.sorted() where language != Self.source {
            for (key, word) in (tables[language] ?? [:]).sorted(by: { $0.key < $1.key }) {
                guard let name = own[key]?.lowercased() else { continue }
                let w = Self.same(word)
                if all[w]?.contains(where: { $0.key == key }) != true { all[w, default: []].append((key, name)) }
            }
        }
        known = all
    }

    /// `word` as macOS says it in English, in small letters. A name of the app's own ("editor", "color picker") stays as it is.
    public func inEnglish(_ word: String, role: String) -> String {
        let w = Self.same(word)
        if english.contains(w) { return w }
        guard let hits = known[w], let first = hits.first else { return role == "AXWebArea" ? "html content" : word.lowercased() } // the web's own name is Safari's, not macOS's
        return (hits.first { $0.key == role } ?? hits.first { $0.key.hasPrefix(role + ":") } ?? first).name
    }

    public static func inEnglish(_ word: String, role: String) -> String {
        let w = word.lowercased()
        return plain.contains(w) ? w : system.inEnglish(w, role: role)
    }

    private static func same(_ s: String) -> String {
        s.lowercased().replacingOccurrences(of: "\u{00a0}", with: " ").replacingOccurrences(of: "\u{2019}", with: "'")
    }

    private static func load(_ path: String) -> [String: [String: String]] {
        guard let data = FileManager.default.contents(atPath: path),
              let all = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any] else { return [:] }
        return all.compactMapValues { $0 as? [String: String] }
    }
}
