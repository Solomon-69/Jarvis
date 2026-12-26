// Whether the app can hear its name right now, worked out every two seconds from what really happens (sound arriving) and not from what
// was once started: a microphone that stops, comes back silent, or is taken away tells nobody. Pure, so it is tested without a microphone.
import Foundation

struct ListeningCheck {
    enum Verdict: Equatable { case off, unsupported, locked, notAllowed, noMicrophone, open, waiting, noWords, listening, restart(String) }

    /// Sound arrives about ten times a second; none for this long means the microphone stopped.
    static let silentStop: TimeInterval = 3
    /// A working microphone is never perfectly silent; one that is for this long is not really connected.
    static let zeros: TimeInterval = 20
    static let longestWait: TimeInterval = 120

    var wanted = false, supported = true, locked = false, allowed = false, hasMicrophone = false
    var isOpen = false
    /// No recognizer runs: the Mac has no speech model yet, or refuses it.
    var isDeaf = false
    /// Seconds since the microphone was opened, since sound last arrived, since it was last more than perfect silence, since the last restart or failed start.
    var opened: TimeInterval = 0, quiet: TimeInterval = 0, zero: TimeInterval = 0, restarted: TimeInterval = .infinity
    /// Starts in a row that did not help: each waits longer than the one before.
    var failures = 0

    var verdict: Verdict {
        if !wanted { return .off }
        if !supported { return .unsupported }
        if locked { return .locked }
        if !allowed { return .notAllowed }
        if !hasMicrophone { return .noMicrophone }
        if !isOpen { return restarted >= wait ? .open : .waiting }
        guard restarted >= wait else { return isDeaf ? .noWords : .listening }
        if min(opened, quiet) > Self.silentStop { return .restart("no sound arrives") }
        if min(opened, zero) > Self.zeros { return .restart("only perfect silence arrives") }
        return isDeaf ? .noWords : .listening
    }

    /// At once the first time, then after 4, 8, 16 … seconds: a muted headset is not restarted for ever.
    private var wait: TimeInterval { failures == 0 ? 0 : min(Self.longestWait, 2 * pow(2, Double(failures))) }
}

/// How long the app goes on listening without its name. Only what was meant for it counts: talk in the room keeps no conversation open.
struct ConversationClock {
    /// Seconds after the last request, answer or finished task.
    static let patience: TimeInterval = 120
    /// While a task runs the user may add to it or change it at any time, also after ten quiet minutes (it was 5 minutes: after that Jarvis seemed to have stopped).
    static let duringTask: TimeInterval = 3600
    /// A sentence begun in time may be finished.
    static let grace: TimeInterval = 15
    private(set) var last: Date
    private var wasRunning = false

    init(_ now: Date) { last = now }
    mutating func meant(_ now: Date) { last = now }

    /// True when the conversation is over.
    mutating func over(_ now: Date, running: Bool, speaking: Bool, talking: Bool) -> Bool {
        if wasRunning != running || (speaking && !running) { last = now }
        wasRunning = running
        return now.timeIntervalSince(last) > (running ? Self.duringTask : Self.patience) + (talking ? Self.grace : 0)
    }
}
