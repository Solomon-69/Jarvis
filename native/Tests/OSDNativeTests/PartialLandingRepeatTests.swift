import XCTest
@testable import OSDNativeSupport

final class PartialLandingRepeatTests: XCTestCase {
    /// The same sentence stood there already and the second one lost letters: that is not complete.
    func testRepeatedWordsWithLettersMissing() {
        let r = PartialLanding.evaluate(before: "move it down a bit", after: "move it down a tmove it down a bit", wanted: "move it down a bit")
        XCTAssertNotEqual(r, .complete)
    }
}
