// Whether the agent is at work on the Mac, in one place. The orb's moving arrow and the blue pointer both follow `on` and nothing else, so
// the person can trust either one: when the arrow in the orb moves about, the pointer is blue, and the other way round.
import AppKit
import Combine

@MainActor
final class WorkState: ObservableObject {
    /// How long a single step of an outside agent (no task of the app) counts as work.
    static let linger: TimeInterval = 3.5
    /// The agent has the Mac now. Off while the person's own hands are on it, although the task is not over.
    @Published private(set) var on = false
    /// Told at once, before the orb is drawn again.
    var onChange: (Bool) -> Void = { _ in }
    /// A task runs or an outside agent has just acted: the person's hands are watched meanwhile (Hands).
    var onUnderWay: (Bool) -> Void = { _ in }
    /// A task of the app, or one another agent started through it, is running.
    var task = false { didSet { if task != oldValue { settle() } } }
    /// The person's own hands are on the Mac.
    var hands = false { didSet { if hands != oldValue { settle() } } }
    private var single: DispatchWorkItem?
    private var underWay = false

    /// One step of an agent. Outside a task it counts as work for a moment.
    func stepped() {
        guard !task else { return }
        single?.cancel()
        let over = DispatchWorkItem { [weak self] in self?.single = nil; self?.settle() }
        single = over
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.linger, execute: over)
        settle()
    }

    private func settle() {
        if task { single?.cancel(); single = nil }
        let now = task || single != nil
        if now != underWay { underWay = now; onUnderWay(now) }
        let on = now && !hands
        guard on != self.on else { return }
        onChange(on)
        self.on = on
    }
}
