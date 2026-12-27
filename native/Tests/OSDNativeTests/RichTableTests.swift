import AppKit
import XCTest
@testable import OSDNativeSupport

/// Round r12 (27 Dec 2026): a table in TextEdit was changed by clicks at guessed places and came out wrong.
final class RichTableTests: XCTestCase {
    private let start = [["Name", "Plot", "Fee"], ["Marco", "7", "£15"], ["Clara", "4", "£120"], ["Oliver", "12", "£20"]]

    /// Through the file format and back, as TextEdit does it.
    private func again(_ page: NSAttributedString) throws -> NSAttributedString {
        let data = try XCTUnwrap(page.rtf(from: NSRange(location: 0, length: page.length)))
        return try XCTUnwrap(NSAttributedString(rtf: data, documentAttributes: nil))
    }

    func testChangesATableAndKeepsThePage() throws {
        let intro = NSAttributedString(string: "Plots of this year\n", attributes: [.font: NSFont.boldSystemFont(ofSize: 18)])
        var page = try again(RichTable.added(start, title: nil, to: intro))
        var found = try XCTUnwrap(RichTable.find(in: page).first)
        XCTAssertEqual(RichTable.texts(found.rows), start)
        let rows = try RichTable.change(found.rows, cells: ["A4": "Yusuf"], remove: ["Marco"], sortBy: "fee", add: [["Dylan", "9", "£25"], ["Total", "", "£165"]])
        page = try again(RichTable.replaced(found, by: rows, in: page))
        found = try XCTUnwrap(RichTable.find(in: page).first)
        XCTAssertEqual(RichTable.texts(found.rows), [["Name", "Plot", "Fee"], ["Yusuf", "12", "£20"], ["Dylan", "9", "£25"], ["Clara", "4", "£120"], ["Total", "", "£165"]])
        XCTAssertEqual(RichTable.find(in: page).count, 1)
        XCTAssertTrue(page.string.hasPrefix("Plots of this year\n"))
        let head = found.rows[0].cells[0].attribute(.font, at: 0, effectiveRange: nil) as? NSFont, body = found.rows[3].cells[0].attribute(.font, at: 0, effectiveRange: nil) as? NSFont
        XCTAssertTrue(head?.fontDescriptor.symbolicTraits.contains(.bold) == true && body?.fontDescriptor.symbolicTraits.contains(.bold) == false)
    }

    /// The Skydive script, part 6 (27 Dec 2026): "make the most expensive day bold and red" was done by dragging with the mouse and damaged the title.
    func testARowBecomesBoldAndRedAndTheOthersStay() throws {
        var page = try again(RichTable.added(start, title: "Plots"))
        var found = try XCTUnwrap(RichTable.find(in: page).first)
        page = try again(RichTable.replaced(found, by: try RichTable.styled(found.rows, ["Clara": ["bold": true, "color": "red"]]), in: page))
        found = try XCTUnwrap(RichTable.find(in: page).first)
        func look(_ row: Int, _ cell: Int) -> (bold: Bool, red: CGFloat) {
            let a = found.rows[row].cells[cell].attributes(at: 0, effectiveRange: nil), c = (a[.foregroundColor] as? NSColor)?.usingColorSpace(.sRGB)
            return ((a[.font] as? NSFont)?.fontDescriptor.symbolicTraits.contains(.bold) == true, (c?.redComponent ?? 0) - (c?.greenComponent ?? 0))
        }
        for c in 0..<3 { XCTAssertTrue(look(2, c).bold); XCTAssertGreaterThan(look(2, c).red, 0.8); XCTAssertFalse(look(1, c).bold); XCTAssertLessThan(look(1, c).red, 0.1) }
        XCTAssertEqual(RichTable.texts(found.rows), start)
        XCTAssertTrue(page.string.hasPrefix("Plots\n"))
        XCTAssertFalse(try RichTable.styled(found.rows, ["3": ["bold": false]])[2].cells[0].fontAttributes(in: NSRange(location: 0, length: 1)).values.contains { ($0 as? NSFont)?.fontDescriptor.symbolicTraits.contains(.bold) == true })
        XCTAssertThrowsError(try RichTable.styled(found.rows, ["£": ["bold": true]]))
        XCTAssertThrowsError(try RichTable.styled(found.rows, ["9": ["bold": true]]))
    }

    func testANewRowGoesAboveTheTotalAndAColumnCanBeAdded() throws {
        let rows = try RichTable.change(RichTable.rows(start + [["Total", "", "£155"]]), cells: ["D1": "Paid", "D2": "yes"], sortBy: "Name", descending: true, add: [["Ada", "3", "£10", "no"]])
        XCTAssertEqual(RichTable.texts(rows).map { $0[0] }, ["Name", "Oliver", "Marco", "Clara", "Ada", "Total"])
        XCTAssertEqual(rows[2].cells.map(\.string), ["Marco", "7", "£15", "yes"])
        XCTAssertThrowsError(try RichTable.change(rows, remove: ["Nobody"]))
        XCTAssertThrowsError(try RichTable.change(rows, sortBy: "Age"))
    }
}
