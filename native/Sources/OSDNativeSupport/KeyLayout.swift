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
