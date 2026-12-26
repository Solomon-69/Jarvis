import AppKit

// Whom a question of macOS is about: "“Voice Memos” would like to use your current location". The box says only a name, so the name counts
// for a running app only when every running app of that name is the same one, made by the same maker.
extension PopupWatcher {
    static let own = "com.solomon.macpilot"
    /// The app this helper is a part of, by the name macOS shows.
    private static let ownName: String = {
        var url = Bundle.main.bundleURL
        while url.path.count > 1 {
            url.deleteLastPathComponent()
            if url.pathExtension == "app", let b = Bundle(url: url) { return b.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? b.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "Jarvis" }
        }
        return "Jarvis"
    }()

    /// The bundle id of the app the words begin with, or "".
    func asker(_ text: String) -> String {
        guard let open = text.first, "“\"«„".contains(open), let end = text.dropFirst().firstIndex(where: { "”\"»".contains($0) }) else { return "" }
        let name = text[text.index(after: text.startIndex)..<end].trimmingCharacters(in: .whitespaces)
        let named = NSWorkspace.shared.runningApplications.filter { ($0.localizedName ?? "").compare(name, options: .caseInsensitive) == .orderedSame }
        if name.compare(Self.ownName, options: .caseInsensitive) == .orderedSame {
            let mine = signer(NSRunningApplication.current)
            return named.allSatisfy { $0.bundleIdentifier == Self.own && signer($0) == mine } ? Self.own : ""
        }
        let ids = Set(named.compactMap(\.bundleIdentifier))
        return ids.count == 1 ? ids.first ?? "" : ""
    }
}
