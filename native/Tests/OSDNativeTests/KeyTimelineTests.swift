import XCTest
@testable import OSDNativeSupport

final class KeyTimelineTests: XCTestCase {
    func testATurnAddsUpAndGoesBesideAButton() {
        let beats = KeyTimeline.mouseBeats([.init(at: 100, ms: 250, look: (-401, 33)), .init(at: 150, ms: 50, button: "left")])
        var x = 0, y = 0, turns = 0
        for case .turn(_, let dx, let dy) in beats { x += dx; y += dy; turns += 1 }
        XCTAssertEqual([x, y, turns], [-401, 33, 20])
        XCTAssertEqual(beats.map(\.at), beats.map(\.at).sorted())
        XCTAssertTrue(beats.contains(.button(at: 200, name: "left", down: false)))
    }

    func testKeysOverlapAndEndInOrder() {
        let beats = KeyTimeline.beats([.init(key: "Up", at: 0, ms: 1000), .init(key: "Left", at: 300, ms: 200), .init(key: "Up", at: 1000, ms: 50)])
        XCTAssertEqual(beats.map { "\($0.at) \($0.key) \($0.down ? "down" : "up")" }, ["0 Up down", "300 Left down", "500 Left up", "1000 Up up", "1000 Up down", "1050 Up up"])
    }

    func testEveryKeyThatGoesDownComesUp() {
        let beats = KeyTimeline.beats([.init(key: "w", at: -5, ms: 0), .init(key: "a", at: 599_999, ms: 5_000)])
        XCTAssertEqual(beats.filter(\.down).count, beats.filter { !$0.down }.count)
        XCTAssertLessThanOrEqual(beats.last!.at, KeyTimeline.longest)
    }

    func testSplit() {
        XCTAssertEqual(KeyTimeline.split("w+a"), ["w", "a"])
        XCTAssertEqual(KeyTimeline.split("+"), ["+"])
    }
}
