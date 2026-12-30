import XCTest
@testable import OSDNativeSupport

final class StandardMenuTests: XCTestCase {
    func testStandardCommandsHaveTheirShortcut() {
        XCTAssertEqual(StandardMenu.shortcut(for: ["File", "New"]), "cmd+n")
        XCTAssertEqual(StandardMenu.shortcut(for: ["File", "Open…"]), "cmd+o")
        XCTAssertEqual(StandardMenu.shortcut(for: ["Edit", "Redo"]), "cmd+shift+z")
        XCTAssertNil(StandardMenu.shortcut(for: ["File", "Move to Trash"]))
        XCTAssertNil(StandardMenu.shortcut(for: ["File"]))
    }
}
