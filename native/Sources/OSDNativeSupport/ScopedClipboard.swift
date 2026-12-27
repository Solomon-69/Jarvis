import AppKit
import Foundation

/// Temporarily places text on an `NSPasteboard` marked transient/concealed so clipboard managers
/// ignore it, and restores the prior contents on exit only if `changeCount` is still ours.
public enum ScopedClipboard {
    public static let transientType = NSPasteboard.PasteboardType("org.nspasteboard.TransientType")
    public static let concealedType = NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType")

    public static func withTemporaryText(
        _ text: String,
        on pb: NSPasteboard = .general,
        body: () throws -> Void
    ) rethrows {
        let temp = NSPasteboardItem()
        temp.setString(text, forType: .string)
        try hold(temp, on: pb, body: body)
    }

    /// The same, with text that is handed over only when an app asks for it.
    public static func withProvider(_ provider: NSPasteboardItemDataProvider, on pb: NSPasteboard = .general, body: () throws -> Void) rethrows {
        let temp = NSPasteboardItem()
        temp.setDataProvider(provider, forTypes: [.string])
        try hold(temp, on: pb, body: body)
    }

    /// Something of ours on the clipboard, marked so that clipboard managers leave it alone.
    public static func put(_ item: NSPasteboardItem, on pb: NSPasteboard = .general) {
        pb.clearContents()
        item.setData(Data(), forType: transientType)
        item.setData(Data(), forType: concealedType)
        pb.writeObjects([item])
    }

    /// Lets `body` copy and paste, then puts back what was on the clipboard.
    public static func keeping(on pb: NSPasteboard = .general, body: (NSPasteboard) throws -> Void) rethrows {
        let saved = contents(pb)
        defer { restore(saved, on: pb) }
        try body(pb)
    }

    /// What was copied on an iPhone or another Mac is marked so, and is fetched from there only when somebody reads it: "Pasting from …" stood on the
    /// screen for twelve seconds and the table could not be changed (new-1, 27 Dec 2026). Jarvis never fetches it. It stays on the other device.
    public static let remoteType = NSPasteboard.PasteboardType("com.apple.is-remote-clipboard")
    public static func isRemote(_ pb: NSPasteboard) -> Bool { pb.types?.contains(remoteType) == true }

    private static func contents(_ pb: NSPasteboard) -> [[NSPasteboard.PasteboardType: Data]] {
        if isRemote(pb) { return [] }
        return (pb.pasteboardItems ?? []).map { item in
            var dict: [NSPasteboard.PasteboardType: Data] = [:]
            for t in item.types { if let d = item.data(forType: t) { dict[t] = d } }
            return dict
        }
    }

    private static func restore(_ saved: [[NSPasteboard.PasteboardType: Data]], on pb: NSPasteboard) {
        pb.clearContents()
        guard !saved.isEmpty else { return }
        pb.writeObjects(saved.map { dict in
            let item = NSPasteboardItem()
            for (t, d) in dict { item.setData(d, forType: t) }
            return item
        })
    }

    private static func hold(_ temp: NSPasteboardItem, on pb: NSPasteboard, body: () throws -> Void) rethrows {
        let saved = contents(pb)
        put(temp, on: pb)
        let expectedChangeCount = pb.changeCount

        defer {
            if pb.changeCount == expectedChangeCount { restore(saved, on: pb) }
        }

        try body()
    }
}
