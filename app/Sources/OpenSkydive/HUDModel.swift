// State of the command bar. The run phase (idle, running, queued, finished, failed) and listening
// are independent, so a run keeps receiving events while the user speaks. Text sent while a run is
// going steers it; after a run ends it continues the same thread until the user starts a new task
// (⌘N). Esc, the stop button or the stop hotkey stops listening first, then the run.
import Foundation
import CoreGraphics

@MainActor
final class HUDModel: ObservableObject {
    enum Phase: Equatable { case idle, running, queued, finished(Bool), failed(String) }
    /// What the next message does: steer the run, continue the last one, or start afresh.
    enum Mode: Equatable { case fresh, steer, continueLast }

    @Published var phase: Phase = .idle
    /// The run ended because nothing can decide (no brain is connected): the output card offers Choose.
    @Published var offersModel = false
    /// Opens Settings > Model (HUDController).
    var openModels: (() -> Void)?
    /// A run was refused for missing approvals: the card offers Allow, which opens the permissions page.
    @Published var offersPermissions = false
    /// A task refused in a browser that is off (issue #65): the card offers to turn it on, after a confirmation.
    @Published var offersBrowser: String?
    var openPermissions: (() -> Void)?
    /// The conversation closed (nobody went on, or "thanks"): the app rests again (HUDController).
    var onConversationEnded: (() -> Void)?
    @Published var isListening = false
    @Published var text = ""
    @Published var levels: [CGFloat] = Array(repeating: 0.12, count: 5)
    @Published var activity = ""
    /// What the run did, newest last: the output card shows it when expanded. Reset by each new run.
    @Published private(set) var transcript: [String] = []
    /// The floating output card shows the whole transcript (OutputFloat grows its panel downward).
    @Published var outputOpen = false
    /// The Agent menu's card is open: HUDController grows the bar's panel for it.
    @Published var expanded = false
    /// Set with `expanded` while a status-row menu's card (Voice or Agent) is open.
    var menuOpen = false
    /// The status-row menus whose card needs the panel's extra room. One card melting back must not
    /// shrink the panel under another that has just opened.
    private var menusNeedingRoom = Set<String>()

    func menu(_ name: String, needsRoom: Bool) {
        if needsRoom { menusNeedingRoom.insert(name) } else { menusNeedingRoom.remove(name) }
        menuOpen = !menusNeedingRoom.isEmpty
        expanded = menuOpen
    }
    private var streaming = false
    /// Under "I'm all ears…": the language, or what became of the last take (sent or left out).
    @Published var listeningLanguage = ""
    @Published private(set) var queued: [String] = []
    /// Bumped whenever the bar takes key, so the view puts the caret in the input field.
    @Published var focusRequest = 0
    /// The last run of the current thread; the next message continues it unless `startFresh`.
    @Published private(set) var lastRunID: String?
    /// Set by "New task": the next message starts a new thread (replacing a running task).
    @Published private(set) var startFresh = false
    /// Recent replies for "say that again" (ReplyRecall); `recalled` is bumped each time one is shown again.
    let recall = ReplyRecall()
    @Published private(set) var recalled = 0

    let supervisor: ServiceSupervisor
    let settings: AppSettings
    /// `(agentID, agentName, screenPoint, stepDescription)` for every acting agent.
    var onStep: ((String, String, CGPoint?, String) -> Void)?
    /// The agent is typing now.
    var onTyping: () -> Void = {}
    /// Claude has the Mac, or no longer has it.
    var onControl: (Bool) -> Void = { _ in }
    /// Passes the active agent id for this command bar's run when it finishes.
    var onRunEnded: ((String?) -> Void)?
    var onRunStarted: (() -> Void)?
    /// A correction went to the running task: the bar steps aside again, like at the start of a run.
    var onSteered: (() -> Void)?
    let voice = VoiceSession()
    private var runID: String?
    private var activeAgentID: String?
    /// Corrections typed after a run was requested but before its run_id arrived.
    private var pending: [(text: String, context: [String: Any]?)] = []
    /// Runs that ended here; their late events must not touch the run that follows.
    private var ended: Set<String> = []
    /// Runs other clients started while the bar had none of its own (the service is shared).
    private var foreign: Set<String> = []
    /// A task someone else gave Jarvis (another agent, a script): the orb works for it too. Ends with its final, or after 25 s of quiet.
    @Published private(set) var otherRun: String?
    private var otherQuiet: Task<Void, Never>?
    /// What was under the pointer when the user started speaking or opened the bar.
    var pointer: PointerContext?
    /// Point shots of the take in progress (PointMarks).
    lazy var pointMarks = PointMarks(model: self)
    private var eventsTask: Task<Void, Never>?

    init(supervisor: ServiceSupervisor, settings: AppSettings) {
        self.supervisor = supervisor
        self.settings = settings
        // Instructions queued while the service or its agent loop was unavailable go out once it answers.
        Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.flushQueue() }
        }
        // Subscribe to /events on launch so direct MCP agents show their cursors even before the bar opens.
        followEvents()
    }

    var client: AgentClient { AgentClient(base: supervisor.baseURL) }
    var isBusy: Bool { phase == .running || isListening }

    var mode: Mode {
        if startFresh { return .fresh }
        if phase == .running { return .steer }
        return lastRunID != nil ? .continueLast : .fresh
    }

    /// Notes what is under the pointer now, unless the pointer is over the bar itself.
    func capturePointer() {
        if let ctx = PointerContext.capture() { pointer = ctx }
    }

    // MARK: Sending

    /// The words of the last task when they were spoken, nil when they were typed.
    private var spoken: String?
    /// Whether the command bar is on the screen (HUDController).
    var isBarUp: () -> Bool = { false }

    /// Whether a run's end needs the card: always for a failure, typed words or an open bar; a spoken task shows only what is worth reading.
    private func shows(_ ok: Bool, _ reply: String) -> Bool {
        guard settings.blob, ok, let spoken, !isBarUp() else { return true }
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
        guard phase != .running && phase != .idle else { return }
        if !expired { SpeechOutput.shared.stop() }
        recall.release()
        queued.removeAll()
        offersModel = false
        offersPermissions = false
        offersBrowser = nil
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
        let queuedSteers = pending
        pending.removeAll()
        for p in queuedSteers { steer(id, p.text, p.context) }
    }

    /// Adds words to a run. An instant action takes none: the service runs them next, as a run of its own, which this one then follows.
    private func steer(_ id: String, _ words: String, _ context: [String: Any]?) {
        Task {
            guard let next = await client.steer(id, words, context: context), next != id else { return }
            if phase == .running { ended.insert(id) }
            begin(String(ui: "Continuing: \(words)"))
            foreign.remove(next)
            started(next)
        }
    }

    private func flushQueue() {
        guard phase == .queued, !queued.isEmpty, supervisor.health != nil else { return }
        text = queued.removeFirst()
        phase = .idle
        submit()
    }

    func stop() {
        SpeechOutput.shared.stop()
        if isListening { endVoice(send: false); return }
        stopRun()
    }

    /// The voice key's tap and RunBadge's stop control during a run: drops any take in progress, ends voice
    /// mode and stops the run, so nothing keeps listening after the task is gone.
    func stopRunAndVoice() {
        if isListening { endVoice(send: false) }
        stopRun()
    }

    /// Ends the bar's run; voice mode, if on, is left as it is.
    /// The person touches the Mac while a task runs, or has let go: the service holds the task's steps meanwhile.
    func handsChanged(_ on: Bool, app: String?) {
        let body: [String: Any] = app.map { ["on": on, "app": $0] } ?? ["on": on]
        Task { _ = try? await client.post("hands", body, timeout: 2) }
    }

    func stopRun() {
        SpeechOutput.shared.stop()
        guard phase == .running else { return }
        let id = runID
        Task { await client.stop(id) }
        markEnded(id)
        pending.removeAll()
        phase = .idle
        activity = String(ui: "Stopped")
        note(activity)
        outputOpen = false
        onRunEnded?(activeAgentID)
        activeAgentID = nil
    }

    /// Scripted screenshots only (HUDModel+Preview): a thread with a last run and its transcript.
    func previewThread(lastRun: String?, transcript lines: [String]) { lastRunID = lastRun; transcript = lines }

    /// Adds a line to the transcript (skipping a repeat) and ends any streamed text line.
    func note(_ line: String) {
        streaming = false
        guard transcript.last != line else { return }
        transcript.append(line)
        if transcript.count > 80 { transcript.removeFirst(transcript.count - 80) }
    }

    private func markEnded(_ id: String?) {
        guard let id else { return }
        ended.insert(id)
        if !startFresh { lastRunID = id }
        runID = nil
    }

    // MARK: Events

    private func followEvents() {
        guard eventsTask == nil else { return }
        let stream = client.events()
        eventsTask = Task { [weak self] in
            for await event in stream { self?.handle(event) }
        }
    }

    private func followOther(_ event: AgentEvent) {
        guard let run = event.runID, run != runID, run != lastRunID, !ended.contains(run) else { return }
        var over = false
        if case .final = event { over = true }
        if case .status(_, let state, _) = event { over = ["stopped", "error", "done"].contains(state) }
        otherQuiet?.cancel()
        if over { if otherRun != nil { otherRun = nil }; return }
        if otherRun != run { otherRun = run }
        otherQuiet = Task { [weak self] in
            try? await Task.sleep(for: .seconds(25))
            if !Task.isCancelled { self?.otherRun = nil }
        }
    }

    private func handle(_ event: AgentEvent) {
        if case .control(let on) = event { onControl(on); return }
        followOther(event)
        // A ring the planner drew (mark_screen) shows whoever's run it is: this bar's, a decider's or an MCP agent's.
        if case .mark(_, let at, let label, let seconds, let strokes) = event { pointMarks.circle(at, label: label, seconds: seconds, strokes: strokes); return }
        // Step events drive the on-screen cursors for every agent, including direct MCP clients and
        // runs started by other callers; only this bar's own active run updates `activity`.
        if case .step(let run, let agentID, let agent, let app, let action, let label, let point) = event {
            let line = Self.describe(action: action, app: app, label: label)
            let name = Self.displayAgent(agent)
            let key = agentID ?? name
            if let run, phase != .running, run != runID, run != lastRunID, !ended.contains(run) {
                foreign.insert(run)
                if foreign.count > 200 { foreign.removeAll() }
            } else if let run, mine(run), phase == .running {
                activeAgentID = key
                activity = line
                note(line)
            }
            onStep?(key, name, point, line)
            if let action, ["type", "key", "fill"].contains(action) { onTyping() }
            return
        }
        if phase != .running, let run = event.runID, run != runID, run != lastRunID, !ended.contains(run) {
            foreign.insert(run)
            if foreign.count > 200 { foreign.removeAll() }
            return
        }
        switch event {
        case .status(let run, let state, let message):
            guard mine(run), phase == .running else { return }
            if ["stopped", "error", "done"].contains(state) { finish(run, ok: state == "done", text: message ?? state); return }
            guard message != "steered" else { return }
            activity = HumanWords.step(state, message)
            note(activity)
        case .step, .mark, .control:
            break
        case .voice(let chunk):
            voiceEvent(chunk)
        case .text(let run, let delta):
            guard mine(run), phase == .running else { return }
            activity = String((activity + delta).suffix(120))
            if streaming, !transcript.isEmpty { transcript[transcript.count - 1] += delta } else { transcript.append(delta); streaming = true }
        case .final(let run, let ok, let text, let code):
            guard mine(run) else { return }
            if code == "nothing" { rest(run); return } // the words asked for nothing: nothing shows
            offersModel = code == "no_model" // fixed under Settings › Model
            offersBrowser = code.flatMap { $0.hasPrefix("browser_off:") ? String($0.dropFirst("browser_off:".count)) : nil }
            finish(run, ok: ok, text: text)
        }
    }

    /// An event belongs to the current run; before its id is known, any run that has not ended here.
    /// A voice event of this bar's run, also once it ended: the spoken answer arrives after the final event (the voice
    /// line is made from it), so an ended run of ours still speaks; another client's run never does.
    func ownsVoice(_ run: String?) -> Bool {
        guard let run else { return true }
        if run == runID { return true }
        return !foreign.contains(run) && (ended.contains(run) || run == lastRunID)
    }

    func mine(_ run: String?) -> Bool {
        guard let run else { return true }
        if let runID { return run == runID }
        return !ended.contains(run) && !foreign.contains(run) && run != lastRunID
    }

    /// Ends the run without a word on the screen.
    private func rest(_ run: String?) {
        guard phase == .running else { return }
        markEnded(runID ?? run)
        phase = .idle
        activity = ""
        onRunEnded?(activeAgentID)
        activeAgentID = nil
    }

    private func finish(_ run: String?, ok: Bool, text: String) {
        guard phase == .running else { return }
        markEnded(runID ?? run)
        let shown = shows(ok, text) // decided first: a card that came up only to go again would blink
        if shown { phase = ok ? .finished(true) : .failed(text) }
        activity = !ok && HumanWords.isTechnical(text) ? HumanWords.reason(text) : text.isEmpty ? (ok ? String(ui: "Done") : String(ui: "Failed")) : text
        note(activity)
        recall.record(activity, ok: ok)
        if !shown { phase = .idle; activity = "" }
        onRunEnded?(activeAgentID)
        activeAgentID = nil
        // Corrections typed before the run's id arrived, for a run that ended that fast.
        guard !pending.isEmpty else { return }
        let rest = pending
        pending.removeAll()
        self.text = rest.map(\.text).joined(separator: "\n")
        pointer = nil
        submit()
    }
}
