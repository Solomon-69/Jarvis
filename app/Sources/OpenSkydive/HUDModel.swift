// State of the command bar. The run phase (idle, running, queued, finished, failed) and listening
// are independent, so a run keeps receiving events while the user speaks. Text sent while a run is
// going steers it; after a run ends it continues the same thread until the user starts a new task
// (⌘N). Esc, the stop button or the stop hotkey stops listening first, then the run.
import AppKit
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
    /// A task done out of sight is finished (code "show_me", src/agent/out-of-sight.js): the card offers to bring its windows up.
    @Published var offersShow = false
    /// The conversation closed (nobody went on, or "thanks"): the app rests again (HUDController).
    var onConversationEnded: (() -> Void)?
    @Published var isListening = false
    @Published var text = ""
    /// How loud the microphone is. By itself, so that only the meters are drawn again twenty times a second and not every view of the model.
    let mic = MicLevels()
    var levels: [CGFloat] { get { mic.levels } set { mic.levels = newValue } }
    @Published var activity = ""
    /// The answer to a question asked while a task runs. It has the card for as long as it takes to read; the task and its pill go on.
    @Published var aside: String?
    /// The top of the screen belongs to a game (its clock stands under the orb): the answer shows at the left instead.
    var asideBeside = false
    /// The words on the card.
    var words: String { aside ?? activity }
    /// What it does this moment, "Opening Photos": it changes with every action (HUDModel+Events). Empty between actions.
    @Published var doing = ""
    var doingOver: Task<Void, Never>?
    /// An action has begun: the orb's arrow and the pointer show it.
    var onAct: () -> Void = {}
    /// What the run did, newest last: the output card shows it when expanded. Reset by each new run.
    @Published var transcript: [String] = []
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
    var streaming = false
    /// Under "I'm all ears…": the language, or what became of the last take (sent or left out).
    @Published var listeningLanguage = ""
    @Published var queued: [String] = []
    /// Bumped whenever the bar takes key, so the view puts the caret in the input field.
    @Published var focusRequest = 0
    /// The last run of the current thread; the next message continues it unless `startFresh`.
    @Published var lastRunID: String?
    /// Set by "New task": the next message starts a new thread (replacing a running task).
    @Published var startFresh = false
    /// Recent replies for "say that again" (ReplyRecall); `recalled` is bumped each time one is shown again.
    let recall = ReplyRecall()
    @Published var recalled = 0

    let supervisor: ServiceSupervisor
    let settings: AppSettings
    /// `(agentID, agentName, screenPoint, stepDescription)` for every acting agent.
    var onStep: ((String, String, CGPoint?, String) -> Void)?
    /// The agent is typing now.
    var onTyping: () -> Void = {}
    /// Claude has the Mac, or no longer has it.
    var onControl: (BrandTheme.Guest) -> Void = { _ in }
    /// Passes the active agent id for this command bar's run when it finishes.
    var onRunEnded: ((String?) -> Void)?
    var onRunStarted: (() -> Void)?
    /// A correction went to the running task: the bar steps aside again, like at the start of a run.
    var onSteered: (() -> Void)?
    let voice = VoiceSession()
    var runID: String?
    var activeAgentID: String?
    /// Corrections typed after a run was requested but before its run_id arrived.
    var pending: [(text: String, context: [String: Any]?)] = []
    /// Runs that ended here; their late events must not touch the run that follows.
    var ended: Set<String> = []
    /// Runs other clients started while the bar had none of its own (the service is shared).
    var foreign: Set<String> = []
    /// A task someone else gave Jarvis (another agent, a script): the orb works for it too. Ends with its final, or after 25 s of quiet.
    @Published var otherRun: String?
    /// Typed and not sent when voice took the field (takeDraft).
    var draft = ""
    var otherQuiet: Task<Void, Never>?
    /// What was under the pointer when the user started speaking or opened the bar.
    var pointer: PointerContext?
    /// Point shots of the take in progress (PointMarks).
    lazy var pointMarks = PointMarks(model: self)
    var eventsTask: Task<Void, Never>?

    init(supervisor: ServiceSupervisor, settings: AppSettings) {
        self.supervisor = supervisor
        self.settings = settings
        // Instructions queued while the service or its agent loop was unavailable go out once it answers.
        Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.flushQueue() }
        }
        // Subscribe to /events on launch so direct MCP agents show their cursors even before the bar opens.
        followEvents()
        SoundEar.shared.busy = { SpeechOutput.shared.isSpeaking }
        SoundEar.shared.tell = { [weak self] body in
            guard let client = self?.client else { return }
            // A service that has begun again knows of no wish: then there is nothing to listen for.
            Task { if let (_, r) = try? await client.post("agent/sound", body, timeout: 3), (r["rules"] as? [Any])?.isEmpty == true { SoundEar.shared.set([]) } }
        }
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
    var spoken: String?
    /// Whether the command bar is on the screen (HUDController).
    var isBarUp: () -> Bool = { false }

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
    /// The person touches the Mac while a task runs, or has let go: a step in the app they click or type in waits meanwhile.
    func handsChanged(_ on: Bool, app: String?, kind: String) {
        let front = NSWorkspace.shared.frontmostApplication
        var body: [String: Any] = ["on": on, "kind": kind, "front": [front?.localizedName, front?.bundleIdentifier].compactMap { $0 }]
        if let app { body["app"] = app }
        Task {
            _ = try? await client.post("hands", body, timeout: 2)
            // The app they clicked in comes to the front a moment after the click.
            guard on, kind == "click" else { return }
            try? await Task.sleep(for: .milliseconds(150))
            let then = NSWorkspace.shared.frontmostApplication
            guard Hands.shared.on, then?.processIdentifier != front?.processIdentifier else { return }
            body["front"] = [then?.localizedName, then?.bundleIdentifier].compactMap { $0 }
            _ = try? await client.post("hands", body, timeout: 2)
        }
    }

    /// Escape twice: the bar's run, and one that Claude Code or a routine started.
    func stopEverything() {
        stopRun()
        Task { await client.stop(nil) }
    }

    func stopRun() {
        SpeechOutput.shared.stop()
        // Between two parts of a task, or when Claude Code or a routine began it, the bar holds no run of its own: Stop still stops what works.
        guard phase == .running else { Task { await client.stop(nil) }; return }
        let id = runID
        Task { await client.stop(id) }
        markEnded(id)
        pending.removeAll()
        phase = .idle
        activity = String(ui: "Stopped")
        doing = ""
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

    func markEnded(_ id: String?) {
        guard let id else { return }
        ended.insert(id)
        if !startFresh { lastRunID = id }
        runID = nil
    }
}
