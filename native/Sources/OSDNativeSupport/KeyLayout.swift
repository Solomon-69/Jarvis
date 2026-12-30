import Carbon
import Foundation

/// Which key types a character on the keyboard the person has chosen now. On a French keyboard the key at the English A types Q, so
/// cmd+a sent by the English place was cmd+q: it quit the app. A character the layout does not have (Arabic, Chinese) keeps its English place.
public final class KeyLayout: @unchecked Sendable {
    public typealias Table = [Character: (code: CGKeyCode, shift: Bool)]
    public static let shared = KeyLayout()
    private let lock = NSLock()
    private var plain: Table = [:], command: Table = [:]

    /// Call on the main thread, once: Carbon tells the layout only there. It follows the person's changes from then on.
    public func follow() {
        read()
        DistributedNotificationCenter.default().addObserver(forName: NSNotification.Name(kTISNotifySelectedKeyboardInputSourceChanged as String), object: nil, queue: .main) { [weak self] _ in self?.read() }
    }

    /// `command`: with Command held, some layouts (Dvorak – QWERTY ⌘) are laid out differently.
    public func key(for ch: Character, command: Bool) -> (code: CGKeyCode, shift: Bool)? {
        lock.withLock { (command ? self.command : plain)[ch] }
    }

    /// The key for a character, its English place where the layout does not have it; nil when that place would quit the app or close its window.
    public static func pick(_ ch: Character, command: Bool, in table: Table, english: (code: CGKeyCode, shift: Bool)?) -> (code: CGKeyCode, shift: Bool)? {
        if let here = table[ch] { return here }
        if ch.isUppercase, let lower = ch.lowercased().first, let here = table[lower] { return (here.code, true) }
        guard let english else { return nil }
        if command, let other = types(english.code, in: table), other == "q" || other == "w" { return nil }
        return english
    }
    public func pick(_ ch: Character, command: Bool, english: (code: CGKeyCode, shift: Bool)?) -> (code: CGKeyCode, shift: Bool)? { Self.pick(ch, command: command, in: lock.withLock { command ? self.command : plain }, english: english) }

    /// What a key types, without Shift.
    public static func types(_ code: CGKeyCode, in table: Table) -> Character? { table.first { $0.value.code == code && !$0.value.shift }?.key }
    /// The last check before a key goes out: would this quit the app although nobody meant to? (30 Dec 2026)
    public func quits(_ code: CGKeyCode, command: Bool, meant: String?) -> Bool { command && meant?.lowercased() != "q" && Self.types(code, in: lock.withLock { self.command }) == "q" }

    private func read() {
        guard let source = TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue() else { return }
        let plain = Self.table(source, command: false), command = Self.table(source, command: true)
        lock.withLock { (self.plain, self.command) = (plain, command) }
    }

    public static func table(_ source: TISInputSource, command: Bool) -> Table {
        guard let raw = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) else { return [:] }
        let data = Unmanaged<CFData>.fromOpaque(raw).takeUnretainedValue() as Data
        var out: Table = [:]
        data.withUnsafeBytes { bytes in
            guard let layout = bytes.bindMemory(to: UCKeyboardLayout.self).baseAddress else { return }
            for shift in [false, true] {
                let mods = UInt32(((command ? cmdKey : 0) | (shift ? shiftKey : 0)) >> 8 & 0xff)
                for code in UInt16(0)...50 where ![36, 48, 49].contains(code) {
                    var dead: UInt32 = 0, n = 0, chars = [UniChar](repeating: 0, count: 4)
                    guard UCKeyTranslate(layout, code, UInt16(kUCKeyActionDown), mods, UInt32(LMGetKbdType()), OptionBits(kUCKeyTranslateNoDeadKeysMask), &dead, 4, &n, &chars) == noErr,
                          n == 1, let ch = String(utf16CodeUnits: chars, count: 1).first, out[ch] == nil else { continue }
                    out[ch] = (CGKeyCode(code), shift)
                }
            }
        }
        return out
    }
}
