import XCTest
@testable import OSDNativeSupport

final class WindowLayoutTests: XCTestCase {
    func testFixedSizeKeepsItsSizeAtTheEdge() {
        let p = [CGRect(x: 8, y: 40, width: 700, height: 800), CGRect(x: 716, y: 40, width: 700, height: 800)], calc = CGSize(width: 232, height: 408)
        let r = WindowLayout.beside(fixed: [nil, calc], p), l = WindowLayout.beside(fixed: [calc, nil], p)
        XCTAssertEqual(r, [CGRect(x: 8, y: 40, width: 1168, height: 800), CGRect(x: 1184, y: 40, width: 232, height: 408)])
        XCTAssertEqual(l, [CGRect(x: 8, y: 40, width: 232, height: 408), CGRect(x: 248, y: 40, width: 1168, height: 800)])
        XCTAssertEqual(WindowLayout.beside(fixed: [nil, nil], p), p)
    }

    private let book = CGRect(x: 0, y: 33, width: 1470, height: 848), big = CGRect(x: 0, y: 25, width: 2560, height: 1335)

    func testEveryGapIsTheSameAndNoWindowIsAQuarter() {
        for (area, under) in [(book, CGFloat(125)), (big, 117)] {
            for n in 1...WindowLayout.room(area) {
                let g = WindowLayout.gap(area), p = WindowLayout.places(n, in: area, under: under)
                XCTAssertEqual(p.count, n)
                for (i, r) in p.enumerated() {
                    XCTAssertEqual(r.minY, under + g); XCTAssertEqual(r.maxY, area.maxY - g)
                    if i > 0 { XCTAssertEqual(r.minX - p[i - 1].maxX, g) }
                }
            }
        }
    }

    func testTwoOnlyWhereBothAreEasyToUse() {
        XCTAssertTrue(WindowLayout.fits([800, 575], in: book)); XCTAssertFalse(WindowLayout.fits([800, 700], in: book))
        XCTAssertFalse(WindowLayout.fits([0, 0, 0], in: book)); XCTAssertTrue(WindowLayout.fits([800, 700, 600], in: big)); XCTAssertFalse(WindowLayout.fits([0, 1100], in: book))
        XCTAssertFalse(WindowLayout.fits([700, 600], in: CGRect(x: 0, y: 25, width: 1280, height: 700)))
    }

    func testOneFillsTheMacBookAndTwoAreHalves() {
        XCTAssertEqual(WindowLayout.places(1, in: book, under: 125), [CGRect(x: 8, y: 133, width: 1454, height: 740)])
        let two = WindowLayout.places(2, in: book, under: 125)
        XCTAssertEqual(two[0].width, two[1].width)
        XCTAssertEqual(two[1].minX - two[0].maxX, 8)
        XCTAssertEqual(WindowLayout.places(1, in: big, under: 117)[0].width, 1600)
    }

    func testTheDockAtTheSideAndNoPill() {
        let side = CGRect(x: 70, y: 33, width: 1400, height: 923), one = WindowLayout.places(1, in: side, under: nil)[0]
        XCTAssertEqual(one, CGRect(x: 78, y: 41, width: 1384, height: 907))
    }

    func testAWindowThatKeepsItsSizeStaysOnTheScreen() {
        let place = CGRect(x: 739, y: 133, width: 723, height: 740)
        XCTAssertEqual(WindowLayout.settle(CGSize(width: 400, height: 300), in: place, area: book), CGPoint(x: 901, y: 353))
        XCTAssertEqual(WindowLayout.settle(CGSize(width: 900, height: 700), in: place, area: book).x, 570)
    }

    func testAWindowThatDoesNotGoNarrowGetsItsRoomAndTheOneBesideItGivesWay() {
        let two = WindowLayout.places(2, in: book, under: 125, least: [0, 900])
        XCTAssertEqual(two[1].width, 900); XCTAssertEqual(two[1].minX - two[0].maxX, 8); XCTAssertEqual(two[0].minX, 8); XCTAssertEqual(two[1].maxX, 1462)
        let left = WindowLayout.places(2, in: book, under: 125, least: [800, 575])
        XCTAssertEqual(left[0].width, 800); XCTAssertEqual(left[1].width, 646); XCTAssertEqual(left[1].maxX, 1462)
    }

    func testOneMoveShowsNothingInBetween() {
        let now = CGRect(x: 100, y: 100, width: 900, height: 700)
        XCTAssertTrue(WindowLayout.sizeFirst(from: now, to: CGRect(x: 739, y: 133, width: 723, height: 740)))
        XCTAssertFalse(WindowLayout.sizeFirst(from: now, to: CGRect(x: 8, y: 133, width: 1454, height: 740)))
    }
}
