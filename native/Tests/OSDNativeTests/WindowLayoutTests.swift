import XCTest
@testable import OSDNativeSupport

final class WindowLayoutTests: XCTestCase {
    private let book = CGRect(x: 0, y: 33, width: 1470, height: 848), big = CGRect(x: 0, y: 25, width: 2560, height: 1335)

    func testEveryGapIsTheSame() {
        for (area, under) in [(book, CGFloat(125)), (big, 117)] {
            for n in 1...4 {
                let g = WindowLayout.gap(area), p = WindowLayout.places(n, in: area, under: under)
                XCTAssertEqual(p.count, n)
                XCTAssertEqual(p.map(\.minY).min(), under + g)
                XCTAssertEqual(p.map(\.maxY).max(), area.maxY - g)
                for i in 0..<n { for j in 0..<i {
                    XCTAssertTrue(p[i] == p[j] || p[i].insetBy(dx: -g + 1, dy: 0).intersection(p[j]).isNull || p[i].insetBy(dx: 0, dy: -g + 1).intersection(p[j]).isNull)
                    XCTAssertTrue(p[i] == p[j] || !p[i].intersects(p[j]))
                } }
            }
        }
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
        let three = WindowLayout.places(3, in: book, under: 125, least: [CGSize(width: 871, height: 0), CGSize(width: 578, height: 0), CGSize(width: 590, height: 0)])
        XCTAssertEqual(three[1].width, 590); XCTAssertEqual(three[2].width, 590)
        XCTAssertEqual(three[1].minX - three[0].maxX, 8); XCTAssertEqual(three[1].maxX, 1462)
        let two = WindowLayout.places(2, in: book, under: 125, least: [CGSize(width: 0, height: 0), CGSize(width: 900, height: 0)])
        XCTAssertEqual(two[1].width, 900); XCTAssertEqual(two[1].minX - two[0].maxX, 8); XCTAssertEqual(two[0].minX, 8)
        let left = WindowLayout.places(2, in: book, under: 125, least: [CGSize(width: 1000, height: 0), CGSize(width: 100, height: 0)])
        XCTAssertEqual(left[0].width, 1000); XCTAssertEqual(left[1].minX - left[0].maxX, 8)
        let odd = WindowLayout.places(2, in: CGRect(x: 0, y: 33, width: 1471, height: 848), under: 125)
        XCTAssertEqual(odd[1].minX - odd[0].maxX, 8)
    }

    func testAWindowThatDoesNotGoShortGetsItsRoomAndTheOneAboveItGivesWay() {
        let p = WindowLayout.places(3, in: book, under: 125, least: [.zero, .zero, CGSize(width: 0, height: 450)])
        XCTAssertEqual(p[2].height, 450); XCTAssertEqual(p[2].minY - p[1].maxY, 8); XCTAssertEqual(p[2].maxY, 873); XCTAssertEqual(p[1].minY, 133)
        let q = WindowLayout.places(3, in: book, under: 125, least: [.zero, CGSize(width: 0, height: 500), .zero])
        XCTAssertEqual(q[1].height, 500); XCTAssertEqual(q[2].minY - q[1].maxY, 8); XCTAssertEqual(q[2].maxY, 873)
    }
}
