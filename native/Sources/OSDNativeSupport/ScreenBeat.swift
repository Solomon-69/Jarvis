import CoreVideo
import Foundation
import QuartzCore

/// The beat of the screen. Safari hands keys to a page once for each picture; a list of keys that starts at the right moment between two pictures
/// never has a key on the edge, where a millisecond decides which picture it belongs to (30 December 2026: about one drive in 15 was lost that way).
public enum ScreenBeat {
    /// When one picture came (seconds of the Mac's own clock) and how long a picture lasts. Nil when the screen does not say so in time.
    public static func read(wait: TimeInterval = 0.08) -> (at: TimeInterval, period: TimeInterval)? {
        var made: CVDisplayLink?
        guard CVDisplayLinkCreateWithActiveCGDisplays(&made) == kCVReturnSuccess, let link = made else { return nil }
        let came = DispatchSemaphore(value: 0), box = Box()
        guard CVDisplayLinkSetOutputHandler(link, { _, _, out, _, _ in
            if box.set(Double(out.pointee.hostTime) / CVGetHostClockFrequency()) { came.signal() }
            return kCVReturnSuccess
        }) == kCVReturnSuccess, CVDisplayLinkStart(link) == kCVReturnSuccess else { return nil }
        let there = came.wait(timeout: .now() + wait) == .success
        let period = CVDisplayLinkGetActualOutputVideoRefreshPeriod(link)
        CVDisplayLinkStop(link)
        guard there, let at = box.value, period > 0.004, period < 0.05 else { return nil }
        return (at, period)
    }

    /// The first moment from now on at which `mark` seconds later is `phase` (0 to 1) of the way from one picture to the next.
    public static func start(mark: TimeInterval, phase: Double, from now: TimeInterval, beat: (at: TimeInterval, period: TimeInterval)) -> TimeInterval {
        let over = (beat.at + phase * beat.period - (now + mark)).truncatingRemainder(dividingBy: beat.period)
        return now + (over < 0 ? over + beat.period : over)
    }

    private final class Box: @unchecked Sendable {
        private let lock = NSLock()
        private var kept: Double?
        var value: Double? { lock.withLock { kept } }
        func set(_ v: Double) -> Bool { lock.withLock { defer { kept = kept ?? v }; return kept == nil } }
    }
}
