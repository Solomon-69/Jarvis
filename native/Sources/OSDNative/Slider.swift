import ApplicationServices
import Foundation

/// A slider moved to a place of its own ("the Dock a little larger", 27 Dec 2026: dragged three times, and nothing moved). Its knob glides there,
/// so that the user sees it, and what counts is where it says it stands afterwards.
enum Slider {
    private static let steps = 8, pause: UInt64 = 25_000_000

    /// `percent`: 0 at its lowest end, 100 at its highest. `value`: in the slider's own unit.
    static func move(pid: pid_t, index: Int, percent: Double?, value: Double?, store: AXStore) async throws -> [String: Any] {
        guard let bar = store.element(pid: pid, index: index) else { throw NativeError.notFound("element \(index) is not there any more") }
        guard AXHelpers.str(bar, kAXRoleAttribute) == kAXSliderRole else { throw NativeError.failed("element \(index) is no slider") }
        let number = { (name: String) in (AXHelpers.attr(bar, name) as? NSNumber)?.doubleValue }
        let low = number(kAXMinValueAttribute) ?? 0, high = number(kAXMaxValueAttribute) ?? 1, was = number(kAXValueAttribute) ?? low
        guard high > low, let goal = percent.map({ low + (high - low) * min(100, max(0, $0)) / 100 }) ?? value.map({ min(high, max(low, $0)) }) else {
            throw NativeError.failed("say how far, 0 to 100 percent")
        }
        for i in 1...steps {
            let at = was + (goal - was) * Double(i) / Double(steps)
            guard AXUIElementSetAttributeValue(bar, kAXValueAttribute as CFString, NSNumber(value: at)) == .success else { break }
            try? await Task.sleep(nanoseconds: pause)
        }
        // Where the app lets no value be set, the knob is pushed on step by step, as the arrow keys do.
        // The app tells the new value a moment late: read at once, one push too many followed (75% asked for, 85% came).
        let near = (high - low) / 40
        for _ in 0..<16 where abs((number(kAXValueAttribute) ?? was) - goal) > near { try? await Task.sleep(nanoseconds: pause * 2) }
        var last = number(kAXValueAttribute) ?? was
        for _ in 0..<60 where abs(last - goal) > near {
            guard AXUIElementPerformAction(bar, (goal > last ? kAXIncrementAction : kAXDecrementAction) as CFString) == .success else { break }
            try? await Task.sleep(nanoseconds: pause * 6)
            let now = number(kAXValueAttribute) ?? last
            if abs(now - goal) >= abs(last - goal) { last = now; break }
            last = now
        }
        let share = { (v: Double) in ((v - low) / (high - low) * 100).rounded() }
        return ["was": share(was), "now": share(last), "goal": share(goal), "there": abs(last - goal) <= (high - low) / 12]
    }
}
