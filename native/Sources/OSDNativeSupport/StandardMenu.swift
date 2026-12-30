import Foundation

/// The commands every Mac app has carry the same shortcut in every language. On a Mac in another language "File > New" is not in the menu bar
/// ("Fichier > Nouveau" is), but the one command with cmd+n is it. On 31 Dec 2026 a letter was not written because "File" was not found.
/// Only commands that are safe and the same everywhere; anything else stays "not found".
public enum StandardMenu {
    private static let keys: [String: [String: String]] = [
        "file": ["new": "cmd+n", "new note": "cmd+n", "new document": "cmd+n", "open": "cmd+o", "close": "cmd+w", "save": "cmd+s", "print": "cmd+p"],
        "edit": ["undo": "cmd+z", "redo": "cmd+shift+z", "cut": "cmd+x", "copy": "cmd+c", "paste": "cmd+v", "select all": "cmd+a"],
    ]
    public static func shortcut(for path: [String]) -> String? {
        guard path.count == 2 else { return nil }
        let name = MenuPick.norm(path[1])
        return keys[MenuPick.norm(path[0])]?[name.hasSuffix("...") ? String(name.dropLast(3)) : name]
    }
}
