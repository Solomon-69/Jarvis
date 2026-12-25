// Which languages voice input listens in. "Automatic" listens in every language this Mac is set up in at once and keeps the
// one that was spoken (MultiASR.swift); a fixed language can be picked in Settings. It once followed the keyboard layout,
// so a French keyboard turned English speech into French words (Solomon 2026-12-25).
import Foundation
import Speech

enum SpeechLanguage {
    /// Stored value of the automatic choice.
    static let automatic = ""

    /// The most languages listened in at once when none is chosen.
    static let most = 3

    /// The languages voice input listens in: the chosen one, or every language this Mac is set up in, the one of its own
    /// menus first; which of them was spoken is found from the speech (MultiASR). The keyboard layout says nothing about it.
    static func locales(for choice: String) -> [Locale] {
        if choice != automatic, let fixed = match(choice) { return [fixed] }
        var out: [Locale] = []
        for id in system() {
            guard let l = match(id), !out.contains(where: { $0.language.languageCode == l.language.languageCode }) else { continue }
            out.append(l)
        }
        return out.isEmpty ? [match("en-US")].compactMap { $0 } : Array(out.prefix(most))
    }

    /// The Mac's preferred languages (the app's own language setting does not change them).
    private static func system() -> [String] {
        (UserDefaults.standard.persistentDomain(forName: UserDefaults.globalDomain)?["AppleLanguages"] as? [String]) ?? Locale.preferredLanguages
    }

    /// Supported recognizer locales, sorted by their display name in the app's language.
    static var choices: [(id: String, name: String)] {
        SFSpeechRecognizer.supportedLocales()
            .map { (id: normalized($0.identifier), name: displayName($0)) }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    static func displayName(_ locale: Locale) -> String {
        AppLanguage.locale.localizedString(forIdentifier: locale.identifier) ?? locale.identifier
    }

    /// The supported locale closest to a language identifier such as "zh-Hans", "zh-Hans-SG" or "en_SG":
    /// the exact locale, else the same language with the same region, else its main locale.
    static func match(_ identifier: String) -> Locale? {
        let supported = SFSpeechRecognizer.supportedLocales()
        let id = normalized(identifier)
        if let exact = supported.first(where: { normalized($0.identifier) == id }) { return exact }
        let want = Locale(identifier: id)
        guard let lang = want.language.languageCode?.identifier else { return nil }
        let same = supported.filter { $0.language.languageCode?.identifier == lang }
        if let region = want.region?.identifier, let hit = same.first(where: { $0.region?.identifier == region }) { return hit }
        let main: [String: String] = ["zh": want.language.script?.identifier == "Hant" ? "zh-TW" : "zh-CN",
                                      "en": "en-US", "es": "es-ES", "fr": "fr-FR", "de": "de-DE", "pt": "pt-BR"]
        if let preferred = main[lang], let hit = same.first(where: { normalized($0.identifier) == preferred }) { return hit }
        return same.first
    }

    private static func normalized(_ id: String) -> String { id.replacingOccurrences(of: "_", with: "-") }
}
