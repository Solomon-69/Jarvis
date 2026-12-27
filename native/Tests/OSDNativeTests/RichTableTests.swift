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

    func testANewRowGoesAboveTheTotalAndAColumnCanBeAdded() throws {
        let rows = try RichTable.change(RichTable.rows(start + [["Total", "", "£155"]]), cells: ["D1": "Paid", "D2": "yes"], sortBy: "Name", descending: true, add: [["Ada", "3", "£10", "no"]])
        XCTAssertEqual(RichTable.texts(rows).map { $0[0] }, ["Name", "Oliver", "Marco", "Clara", "Ada", "Total"])
        XCTAssertEqual(rows[2].cells.map(\.string), ["Marco", "7", "£15", "yes"])
        XCTAssertThrowsError(try RichTable.change(rows, remove: ["Nobody"]))
        XCTAssertThrowsError(try RichTable.change(rows, sortBy: "Age"))
    }
}
