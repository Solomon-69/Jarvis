import XCTest
@testable import OSDNativeSupport

final class PageKeysTests: XCTestCase {
    func testAnAddressFieldNobodyTypedInGivesTheKeyboardToThePage() {
        XCTAssertTrue(AddressField.untouched("", url: "https://play2048.co/"))
        XCTAssertTrue(AddressField.untouched("play2048.co", url: "https://play2048.co/"))
        XCTAssertTrue(AddressField.untouched("file:///tmp/my page.html", url: "file:///tmp/my%20page.html"))
        XCTAssertFalse(AddressField.untouched("cats and dogs", url: "https://play2048.co/"))
    }
}
