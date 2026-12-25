// macOS ties each permission to the app's signature. After the signature changes, the old entry stays in System Settings with its
// switch on, but no longer counts: Jarvis cannot work and the page looks as if everything is allowed. So Jarvis remembers the signature
// each permission last worked with. When it stops working under another signature, Jarvis removes its own old entry, and the next Allow
// makes a fresh one. A permission the person switched off keeps its signature, so it is never touched. Once per signature, so no loop.
import Foundation

struct PermissionRepair: Equatable {
    /// The signature each permission last worked with, and the one it was last repaired for.
    var worked: [String: String] = [:]
    var repaired: [String: String] = [:]

    /// The permissions whose old entries go. `known`: this Mac has finished the first-run pages, so entries from before the first record may exist.
    mutating func plan(signature: String, granted: [String: Bool], known: Bool, remembered: Set<String> = []) -> [String] {
        var stale: [String] = []
        for (name, on) in granted.sorted(by: { $0.key < $1.key }) {
            let last = worked[name], other = last.map { $0 != signature } ?? known
            // A remembered answer may belong to the old signature; a live one cannot.
            if on, !(remembered.contains(name) && last != nil && other) { worked[name] = signature; continue }
            guard other, repaired[name] != signature else { continue }
            repaired[name] = signature
            stale.append(name)
        }
        return stale
    }
}
