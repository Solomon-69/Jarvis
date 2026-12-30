import XCTest
import QuartzCore
@testable import OSDNativeSupport

final class ScreenBeatTests: XCTestCase {
    func testTheMarkLiesAtItsPlaceBetweenTwoPictures() {
        let beat = (at: 100.0, period: 1.0 / 60)
        for (now, phase) in [(100.003, 0.5), (107.71, 0.25), (99.2, 0.5)] {
            let start = ScreenBeat.start(mark: 0.06, phase: phase, from: now, beat: beat), place = ((start + 0.06 - beat.at) / beat.period).truncatingRemainder(dividingBy: 1)
            XCTAssertEqual(place < 0 ? place + 1 : place, phase, accuracy: 0.001)
            XCTAssertGreaterThanOrEqual(start, now); XCTAssertLessThan(start - now, beat.period + 1e-9)
        }
    }
    /// The screen of this Mac keeps its beat: two readings a while apart agree. Skipped where there is no screen.
    func testTwoReadingsAgree() throws {
        guard let a = ScreenBeat.read() else { throw XCTSkip("no screen") }
        Thread.sleep(forTimeInterval: 0.5)
        guard let b = ScreenBeat.read() else { throw XCTSkip("no screen") }
        let beats = (b.at - a.at) / a.period, off = abs(beats - beats.rounded()) * a.period
        print("BEAT period \(a.period * 1000) ms, two readings \(off * 1000) ms apart, first picture \((a.at - CACurrentMediaTime()) * 1000) ms from now")
        XCTAssertLessThan(off, 0.001)
    }
}
