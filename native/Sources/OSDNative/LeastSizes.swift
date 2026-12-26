import Foundation

/// The smallest width each app's window takes, learned from what it really did and kept. Known beforehand, a window goes to its place once;
/// tried out every time, it went there, sprang back to its own size, and was moved again: the shaking window of 26 Dec 2026.
enum LeastSizes {
    private static let key = "leastWidths", lock = NSLock()
    /// Measured on macOS 27; what an app does later counts more.
    private static let known: [String: Double] = ["com.anthropic.claudefordesktop": 800]

    static func width(_ bundle: String) -> CGFloat { lock.withLock { CGFloat(saved()[bundle] ?? known[bundle] ?? 0) } }

    /// `asked`: the width it was given; `got`: the one it took.
    static func learn(_ bundle: String, asked: CGFloat, got: CGFloat) {
        guard !bundle.isEmpty else { return }
        lock.withLock {
            var all = saved()
            let was = all[bundle] ?? known[bundle] ?? 0
            if got > asked + 1 { all[bundle] = Double(got.rounded(.up)) } else if got < CGFloat(was) - 1 { all[bundle] = Double(got.rounded(.down)) } else { return }
            UserDefaults.standard.set(all, forKey: key)
        }
    }

    private static func saved() -> [String: Double] { UserDefaults.standard.dictionary(forKey: key) as? [String: Double] ?? [:] }
}
