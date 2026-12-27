import AppKit
import XCTest
@testable import OSDNativeSupport

final class ScopedClipboardTests: XCTestCase {
    private func makeIsolatedPasteboard() -> NSPasteboard {
        NSPasteboard(name: .init("com.solomon.macpilot.test.\(UUID().uuidString)"))
    }

    func testMarksTransientAndRestoresUnchangedClipboard() {
        let pb = makeIsolatedPasteboard()
        defer { pb.releaseGlobally() }

        pb.clearContents()
        pb.setString("original clipboard", forType: .string)

        var sawText: String?
        var sawTypes: Set<NSPasteboard.PasteboardType> = []
        ScopedClipboard.withTemporaryText("temp 🚀", on: pb) {
            sawText = pb.string(forType: .string)
            sawTypes = Set(pb.pasteboardItems?.first?.types ?? [])
        }

        XCTAssertEqual(sawText, "temp 🚀")
        XCTAssertTrue(sawTypes.contains(.string))
        XCTAssertTrue(sawTypes.contains(ScopedClipboard.transientType))
        XCTAssertTrue(sawTypes.contains(ScopedClipboard.concealedType))
        XCTAssertEqual(pb.string(forType: .string), "original clipboard")
    }

    func testLeavesUserClipboardAloneWhenChangeCountAdvances() {
        let pb = makeIsolatedPasteboard()
        defer { pb.releaseGlobally() }

        pb.clearContents()
        pb.setString("before", forType: .string)

        ScopedClipboard.withTemporaryText("temp", on: pb) {
            // Simulate the user copying something else while the temporary paste is active.
            pb.clearContents()
            pb.setString("user copied this", forType: .string)
        }

        XCTAssertEqual(pb.string(forType: .string), "user copied this")
    }

    /// Counts how often somebody wants the words: each time would be a "Pasting from iPhone" on the screen.
    private final class Phone: NSObject, NSPasteboardItemDataProvider {
        var asked = 0
        func pasteboard(_ pasteboard: NSPasteboard?, item: NSPasteboardItem, provideDataForType type: NSPasteboard.PasteboardType) { asked += 1; item.setString("from the phone", forType: type) }
    }

    func testNeverFetchesWhatWasCopiedOnAnotherDevice() {
        let pb = makeIsolatedPasteboard(), phone = Phone(), item = NSPasteboardItem()
        defer { pb.releaseGlobally() }
        item.setDataProvider(phone, forTypes: [.string])
        item.setData(Data(), forType: ScopedClipboard.remoteType)
        pb.clearContents()
        pb.writeObjects([item])

        var saw: String?
        ScopedClipboard.withTemporaryText("ours", on: pb) { saw = pb.string(forType: .string) }
        XCTAssertEqual(saw, "ours")
        XCTAssertEqual(phone.asked, 0)
        XCTAssertNil(pb.string(forType: .string), "nothing of ours stays behind")
    }
}
