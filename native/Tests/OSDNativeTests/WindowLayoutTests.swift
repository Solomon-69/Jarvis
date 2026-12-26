import XCTest
@testable import OSDNativeSupport

/// The user, 26 Dec 2026: from the top of the Dock to the menu bar, against the walls and each other, no gap, and nothing kept free for the orb.
final class WindowLayoutTests: XCTestCase {
    private let dock = CGRect(x: 0, y: 33, width: 1470, height: 848), hidden = CGRect(x: 0, y: 33, width: 1470, height: 923), big = CGRect(x: 0, y: 25, width: 2560, height: 1335)
    private let side = CGRect(x: 70, y: 33, width: 1401, height: 923)

    func testNoGapOnAnySideForOneTwoAndThree() {
        for area in [dock, hidden, big, side] {
            for n in 1...3 {
                let p = WindowLayout.places(n, in: area)
                XCTAssertEqual(p.count, n); XCTAssertEqual(p[0].minX, area.minX); XCTAssertEqual(p[n - 1].maxX, area.maxX)
                for (i, r) in p.enumerated() {
                    XCTAssertEqual(r.minY, area.minY); XCTAssertEqual(r.maxY, area.maxY)
                    if i > 0 { XCTAssertEqual(r.minX, p[i - 1].maxX) }
                }
            }
        }
        XCTAssertEqual(WindowLayout.places(1, in: big), [big])
    }

    func testTwoOnlyWhereBothAreEasyToUse() {
        XCTAssertTrue(WindowLayout.fits([800, 575], in: dock)); XCTAssertFalse(WindowLayout.fits([800, 700], in: dock)); XCTAssertFalse(WindowLayout.fits([0, 1100], in: dock))
        XCTAssertTrue(WindowLayout.fits([800, 700, 600], in: big))
        XCTAssertFalse(WindowLayout.fits([0, 0, 0], in: dock)); XCTAssertTrue(WindowLayout.fits([0, 0, 0], in: dock, asked: true)) // three on a small screen only when they ask for it
    }

    func testAWindowThatDoesNotGoNarrowGetsItsRoomAndTheOneBesideItGivesWay() {
        let two = WindowLayout.places(2, in: dock, least: [0, 900])
        XCTAssertEqual(two[1].width, 900); XCTAssertEqual(two[1].minX, two[0].maxX); XCTAssertEqual(two[0].minX, 0); XCTAssertEqual(two[1].maxX, 1470)
        let left = WindowLayout.places(2, in: dock, least: [800, 575])
        XCTAssertEqual(left[0].width, 800); XCTAssertEqual(left[1].width, 670); XCTAssertEqual(left[1].maxX, 1470)
    }

    func testFixedSizeKeepsItsSizeAtTheEdgeAndTheOtherTakesTheRest() {
        let p = WindowLayout.places(2, in: dock), calc = CGSize(width: 232, height: 408)
        XCTAssertEqual(WindowLayout.beside(fixed: [nil, calc], p), [CGRect(x: 0, y: 33, width: 1238, height: 848), CGRect(x: 1238, y: 33, width: 232, height: 408)])
        XCTAssertEqual(WindowLayout.beside(fixed: [calc, nil], p), [CGRect(x: 0, y: 33, width: 232, height: 408), CGRect(x: 232, y: 33, width: 1238, height: 848)])
        XCTAssertEqual(WindowLayout.beside(fixed: [nil, nil], p), p)
    }

    func testAWindowThatKeepsItsSizeStandsUnderTheMenuBar() {
        let place = CGRect(x: 735, y: 33, width: 735, height: 848)
        XCTAssertEqual(WindowLayout.settle(CGSize(width: 401, height: 300), in: place, area: dock), CGPoint(x: 902, y: 33))
        XCTAssertEqual(WindowLayout.settle(CGSize(width: 900, height: 700), in: place, area: dock), CGPoint(x: 570, y: 33))
    }

    func testAWindowThatFitsAlreadyStays() {
        for r in [dock, CGRect(x: 0, y: 33, width: 735, height: 848), CGRect(x: 735, y: 34, width: 735, height: 847)] { XCTAssertTrue(WindowLayout.fitsAlready(r, in: dock)) }
        for r in [CGRect(x: 8, y: 133, width: 1454, height: 740), CGRect(x: 0, y: 33, width: 735, height: 700), CGRect(x: 300, y: 33, width: 800, height: 848), CGRect(x: 0, y: 33, width: 1500, height: 848)] { XCTAssertFalse(WindowLayout.fitsAlready(r, in: dock)) }
    }

    func testOneMoveShowsNothingInBetween() {
        let now = CGRect(x: 100, y: 100, width: 900, height: 700)
        XCTAssertTrue(WindowLayout.sizeFirst(from: now, to: CGRect(x: 735, y: 33, width: 735, height: 848)))
        XCTAssertFalse(WindowLayout.sizeFirst(from: now, to: dock))
    }
}
