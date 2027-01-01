import XCTest
@testable import OSDNativeSupport

final class PageKeysTests: XCTestCase {
    func testAnAddressFieldNobodyTypedInGivesTheKeyboardToThePage() {
        XCTAssertTrue(AddressField.untouched("", url: "https://play2048.co/"))
        XCTAssertTrue(AddressField.untouched("play2048.co", url: "https://play2048.co/"))
        XCTAssertTrue(AddressField.untouched("file:///tmp/my page.html", url: "file:///tmp/my%20page.html"))
        XCTAssertFalse(AddressField.untouched("cats and dogs", url: "https://play2048.co/"))
    }

    func testTheSamePageIsNotOpenedTwice() {
        XCTAssertTrue(AddressField.same("https://www.python.org/", "http://python.org"))
        XCTAssertTrue(AddressField.same("https://en.wikipedia.org/wiki/Main_Page", "https://en.wikipedia.org/wiki/Main_Page"))
        XCTAssertFalse(AddressField.same("https://en.wikipedia.org/wiki/Mars", "https://en.wikipedia.org/wiki/Main_Page"))
        XCTAssertFalse(AddressField.same("", ""))
    }

    func testOnlyWhatTheBrowserAddedIsTakenAway() {
        XCTAssertTrue(AddressField.completed("bbc.co.uk/weather", typed: "bbc.co.uk", selected: "/weather"))
        XCTAssertFalse(AddressField.completed("bbc.co.uk", typed: "bbc.co.uk", selected: ""))
        XCTAssertFalse(AddressField.completed("bbc.co.uk", typed: "bbc.co.uk", selected: "bbc.co.uk"))
        XCTAssertFalse(AddressField.completed("old.com/page", typed: "bbc.co.uk", selected: "/page"))
    }
}
