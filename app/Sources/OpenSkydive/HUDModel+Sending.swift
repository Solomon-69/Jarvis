// Sending what was typed or said: a new run, a steer or a continuation, and what becomes of the output card.
import Foundation

extension HUDModel {
    /// Whether a run's end needs the card: always for a failure, typed words or an open bar; a spoken task shows only what is worth reading.
    func shows(_ ok: Bool, _ reply: String) -> Bool {
        guard settings.blob, ok, !offersShow, let spoken, !isBarUp() else { return true }
        return SpokenReply.isWorthReading(asked: spoken, reply: reply)
    }

    /// Sends the field, or `said` (a voice take) while the field keeps showing the next take.
    func submit(_ said: String? = nil, point: [String: Any]? = nil) {
        let instruction = (said ?? text).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !instruction.isEmpty else { return }
        if said == nil { text = "" }
        // What is said to a task in progress adds to it: its answer may be to either part.
        spoken = said.map { phase == .running && spoken != nil ? "\(spoken ?? "") \($0)" : $0 }
        if recallReply(instruction) { pointer = nil; return }
        var context = pointer?.json
        if let point { context = (context ?? [:]).merging(["point": point]) { $1 } }
        // Point shots off: the service takes no shot of its own for "this" (src/point/context.js); the pointer still goes.
        else if !settings.pointShots, context != nil { context?["point"] = ["shots": false] }
        pointer = nil
        switch mode {
        case .steer:
            activity = String(ui: "Steering: \(instruction)")
            note(activity)
            onSteered?()
            if let runID {
                steer(runID, instruction, context)
            } else {
                pending.append((instruction, context))
            }
        case .continueLast:
            begin(String(ui: "Continuing: \(instruction)"))
            let last = lastRunID
            Task {
                if let id = await client.steer(last, instruction, context: context) { started(id); return }
                // The service no longer knows that run (it restarted): continue its thread instead.
                await request(instruction, context: context, thread: nil)
            }
        case .fresh:
            let thread = startFresh ? "new" : nil
            startFresh = false
            begin(String(ui: "Planning…"))
            Task { await request(instruction, context: context, thread: thread) }
        }
    }

    /// The button "Show me": the same as saying it, so there is one way only.
    func showWork() {
        offersShow = false
        submit("Show me what you did")
    }

    /// Starts a new task on the next message; the current thread's history is left behind, and so
    /// is any text left in the field (an earlier, unsent instruction): a new task starts empty.
    func newTask() {
        SpeechOutput.shared.stop()
        startFresh = true
        lastRunID = nil
        text = ""
        if phase != .running && phase != .queued { phase = .idle; activity = ""; outputOpen = false }
        focusRequest += 1
    }

    /// The output card's close button: a finished, failed or queued result goes and the bar is idle again
    /// (the thread is kept; a queued instruction is dropped). Never closes a running task. `expired`: the card
    /// timed out (OutputExpiry), so a reply still being spoken carries on and the bar's field is left as it is.
    func dismissOutput(expired: Bool = false) {
        if aside != nil, phase == .running { // read: the card goes, the task goes on
            if !expired { SpeechOutput.shared.stop() }
            aside = nil
            return
        }
        guard phase != .running && phase != .idle else { return }
        if !expired { SpeechOutput.shared.stop() }
        recall.release()
        queued.removeAll()
        offersModel = false
        offersPermissions = false
        offersBrowser = nil
        offersShow = false
        phase = .idle
        activity = ""
        outputOpen = false
        if !expired { focusRequest += 1 }
    }

    /// A reply shown again (ReplyRecall): the result card comes back with its own countdown.
    func showRecalled(_ line: String, ok: Bool) {
        offersModel = false
        offersPermissions = false
        offersBrowser = nil
        offersShow = false
        activity = line
        transcript = [line]
        outputOpen = false
        phase = ok ? .finished(true) : .failed(line)
        recalled += 1
    }

    func begin(_ line: String) {
        SpeechOutput.shared.stop()
        recall.release()
        // A run this one replaces (a new task while running) must not finish it with its late events.
        if let runID { ended.insert(runID) }
        pending.removeAll()
        offersModel = false
        offersPermissions = false
        offersBrowser = nil
        offersShow = false
        phase = .running
        runID = nil
        activity = line
        transcript = [line]
        streaming = false
        outputOpen = false
        NSLog("Jarvis: \(line.prefix(12)) run")
        followEvents()
        onRunStarted?()
    }

    private func request(_ instruction: String, context: [String: Any]?, thread: String?) async {
        switch await client.run(instruction, context: context, thread: thread) {
        case .started(let id):
            started(id)
        case .unavailable(let why):
            guard phase == .running, runID == nil else { return }
            queued.append(instruction)
            pending.removeAll()
            phase = .queued
            activity = why.isEmpty ? String(ui: "Getting ready. This starts in a moment: \(instruction)") : why
            onRunEnded?(activeAgentID)
            activeAgentID = nil
        case .rejected(let why):
            guard phase == .running, runID == nil else { return }
            pending.removeAll()
            activity = HumanWords.reason(localizedLookup(why))
            phase = .failed(activity)
            onRunEnded?(activeAgentID)
            activeAgentID = nil
        case .refused:
            guard phase == .running, runID == nil else { return }
            pending.removeAll()
            offersPermissions = true
            activity = String(ui: "Allow Screen Recording and Accessibility first: without them Jarvis cannot see or click.")
            phase = .failed(activity)
            onRunEnded?(activeAgentID)
            activeAgentID = nil
            openPermissions?()
        }
    }

    /// The service answered with the run's id: corrections typed meanwhile go to it as steers.
    func started(_ id: String) {
        guard phase == .running, runID == nil else {
            // The run already ended (its events beat the HTTP answer): it is the one to continue.
            if phase != .running { lastRunID = startFresh ? nil : id }
            return
        }
        ended.remove(id)
        runID = id
        foreign.remove(id) // it began while they still talked, before its number was known here: its answer is ours to speak
        let queuedSteers = pending
        pending.removeAll()
        for p in queuedSteers { steer(id, p.text, p.context) }
    }

    /// Adds words to a run. An instant action takes none: the service runs them next, as a run of its own, which this one then follows.
    func steer(_ id: String, _ words: String, _ context: [String: Any]?) {
        Task {
            guard let next = await client.steer(id, words, context: context), next != id else { return }
            if phase == .running { ended.insert(id) }
            begin(String(ui: "Continuing: \(words)"))
            foreign.remove(next)
            started(next)
        }
    }

    func flushQueue() {
        guard phase == .queued, !queued.isEmpty, supervisor.health != nil else { return }
        text = queued.removeFirst()
        phase = .idle
        submit()
    }
}
