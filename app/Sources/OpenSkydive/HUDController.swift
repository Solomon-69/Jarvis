// Owns the command bar panel (HUDPanel) near the top of the screen: its content, place, voice key and flights.
import AppKit
import Combine
import Carbon.HIToolbox
import SwiftUI

@MainActor
final class HUDController {
    let model: HUDModel
    let companion = CursorCompanion()
    /// The Mac's own pointer, which goes to each step while the blob is on (no agent cursor, no glow).
    let pointer = RealPointer()
    let work = WorkState()
    /// "Hey Jarvis" while the app rests (HUDController+Wake).
    let wake = WakeWord.shared
    var wakeSubs = Set<AnyCancellable>()
    var escapes: Any?
    /// The app itself in the top-right corner (AppSettings.blob).
    var blob: Blob!
    /// The other tasks acting on the Mac (MCP agents, runs of other clients), listed under the bar.
    let board = TaskBoard()
    /// Set by AppDelegate: the gear capsule in the status row opens the Settings window.
    var onOpenSettings: (() -> Void)?
    let settings: AppSettings
    let panel: HUDPanel
    private let flight = PanelFlight()
    /// The factor the panel was last sized for; the content draws at it (ScaledContent).
    private let contentScale: PanelScale
    /// The run's result, floating where the run acted rather than under the bar.
    var output: OutputFloat!
    /// While the run goes on with the bar away: our mark and a small status capsule at the top.
    var badge: RunBadge!
    private let voiceKey = VoiceKeyMonitor()
    /// The bar's state when a voice-key hold began, kept so an aborted hold can put it back.
    private var beforeHold: (visible: Bool, text: String)?
    /// 14 pt margin, the 56 pt bar, a Pill gap and one Pill row (Pill.swift), 14 pt margin, plus slack for the glass edge.
    static let size = NSSize(width: 600, height: 136)
    /// Extra panel height while the Agent menu is open, for its chip rows; the panel grows downward, its top stays put.
    static let menuExtra: CGFloat = 500
    /// Extra panel width on each side while the Agent menu is open, for its levels card to the right of the
    /// card. Both sides grow, so the centred bar does not move.
    static let menuSide: CGFloat = 170
    private var expandSub: AnyCancellable?
    private var boardSub: AnyCancellable?
    private var workSub: AnyCancellable?
    private var scaleSub: AnyCancellable?
    var lockSub: AnyCancellable?
    /// Top-left corner the app last placed the bar at; a move away from it, outside a flight, is a user drag.
    var placedTopLeft: NSPoint?

    init(settings: AppSettings, supervisor: ServiceSupervisor) {
        self.settings = settings
        contentScale = PanelScale(settings.hudScale)
        model = HUDModel(supervisor: supervisor, settings: settings)
        panel = HUDPanel(contentRect: NSRect(origin: .zero, size: Self.size),
                         styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView],
                         backing: .buffered, defer: false)
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.isMovableByWindowBackground = !settings.barLocked
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient]
        let view = ScaledContent(scale: contentScale) {
            HUDView(model: model, supervisor: supervisor, board: board, openSettings: { [weak self] in self?.onOpenSettings?() })
        }
        .modifier(FlightEffect(state: flight.state))
        let host = NSHostingView(rootView: LocalizedRoot { view })
        panel.contentView = host
        panel.onCancel = { [weak self] in self?.escape() }
        panel.onUserClick = { [weak self] in self?.model.focusRequest += 1 }
        panel.onNewTask = { [weak self] in self?.model.newTask() }
        panel.onScale = { [weak self] steps in self?.scale(by: steps) }
        output = OutputFloat(model: model, settings: settings) { [weak self] in
            guard let self else { return .zero }
            return self.panel.isVisible ? self.panel.frame : HUDPlacement.frame(for: self.panelSize())
        }
        output.barVisible = { [weak self] in self?.panel.isVisible ?? false }
        badge = RunBadge(model: model, settings: settings, openBar: { [weak self] in self?.show(listen: settings.iconClickListens) },
                         barVisible: { [weak self] in self?.panel.isVisible ?? false })
        blob = Blob(model: model, work: work, settings: settings, supervisor: supervisor, talk: { [weak self] in self?.toggleVoice() },
                    type: { [weak self] in self?.show(listen: false) },
                    openSettings: { [weak self] in self?.onOpenSettings?() })
        badge.blob = blob
        model.isBarUp = { [weak self] in self?.panel.isVisible ?? false }
        // Clicking elsewhere closes an idle bar, so it never keeps taking keys in the background.
        NotificationCenter.default.addObserver(forName: NSWindow.didResignKeyNotification, object: panel, queue: .main) { [weak self] _ in
            Task { @MainActor in
                guard let self, !self.model.isBusy, self.model.text.isEmpty else { return }
                self.hide()
            }
        }

        // A drag of the bar is remembered: the next open puts it in the same place.
        NotificationCenter.default.addObserver(forName: NSWindow.didMoveNotification, object: panel, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.noteMove() }
        }

        // @Published sinks run before the property changes, so they pass the new value on.
        expandSub = model.$expanded.removeDuplicates().sink { [weak self] open in
            Task { @MainActor in self?.resize(expanded: open) }
        }
        boardSub = board.$items.map(TaskBoard.height(for:)).removeDuplicates().sink { [weak self] rows in
            Task { @MainActor in self?.resize(rows: rows) }
        }
        scaleSub = settings.$hudScale.removeDuplicates().sink { [weak self] s in
            Task { @MainActor in self?.resize(scale: s) }
        }
        watchPlace()
        watchWakeWord()
        // The blue pointer and the orb's arrow go by the same state. While a task runs (one another agent started too), the person's first
        // touch stops it and letting go lets it go on (Hands).
        work.onChange = { [weak self] on in self?.pointer.work(on && settings.blob) }
        work.onUnderWay = { on in on ? Hands.shared.start() : Hands.shared.stop() }
        Hands.shared.report = { [weak model] on, app in model?.handsChanged(on, app: app) }
        Hands.shared.onChange.append { [weak self] on in self?.work.hands = on }
        workSub = model.$phase.combineLatest(model.$otherRun).map { $0 == .running || $1 != nil }.removeDuplicates().sink { [weak self] on in
            self?.work.task = on
        }
        model.onStep = { [weak self] id, agent, point, label in
            guard let self else { return }
            if settings.blob {
                self.work.stepped()
                if let point { self.blob.letThrough(point); self.pointer.glide(to: point, speed: settings.mouseSpeed) }
            } else {
                self.companion.follow(id: id, agent: agent, point: point, label: label)
            }
            // A direct MCP agent (`mcp:<client>`) is always its own task; any other step while the bar
            // runs is the bar's run (its planner or delegated agent), shown in the output card.
            if self.model.phase == .running, !id.hasPrefix("mcp:") {
                self.board.remove(id: id)
                if let point { self.output.follow(point: point) }
            } else {
                self.board.step(id: id, agent: agent, line: label)
            }
        }
        model.onControl = { [weak self] on in
            BrandTheme.shared.isClaude = on // first, so that the pointer puts the right colour on
            self?.pointer.recolour()
            self?.work.claude = on
        }
        model.onTyping = { [weak self] in self?.pointer.typing() }
        model.openModels = { [weak self] in SettingsView.request(.model); self?.onOpenSettings?() }
        model.onRunStarted = { [weak self] in self?.collapse() }
        model.onSteered = { [weak self] in self?.collapse() }
        model.onRunEnded = { [weak self] id in
            if let id { self?.companion.dismiss(id: id, after: 1.8) }
        }
    }

    var isVisible: Bool { panel.isVisible }

    /// A run starts or takes a correction: the bar steps aside for RunBadge (our mark and a talk capsule), in
    /// voice mode too: listening goes on, the capsule shows what is heard, and its stop control stays in reach.
    /// Summoning the bar again brings the field back, listening (listenOnOpen) and ready for typing.
    private func collapse() {
        guard panel.isVisible else { badge.sync(running: true); return }
        panel.orderOut(nil)
        badge.sync(running: true)
    }

    func toggle() { isVisible ? close() : show() }

    /// The user closes the bar (hotkey, Dock): voice mode that its open started ends too, or RunBadge's
    /// "Listening" capsule would stay up. During a run voice mode stays, to steer it.
    private func close() {
        if model.isListening, model.phase != .running { model.endVoice(send: false) }
        hide()
    }

    /// `takeKey` is true when the user summoned the bar: it then receives typing while another app
    /// stays frontmost. Scripted opens pass false so they never capture the user's keystrokes.
    /// The pointer's context is noted before the bar appears, so "this" means what the user was
    /// pointing at, not the bar. `anchor` (a Dock click) makes the bar fly up out of that point.
    /// `listen` overrides listenOnOpen: an icon click follows AppSettings.iconClickListens.
    func show(takeKey: Bool = true, from anchor: NSPoint? = nil, listen: Bool? = nil) {
        model.capturePointer()
        position()
        // With the blob on, every open comes out of it, whatever summoned the bar.
        let anchor = settings.blob ? blob.centre : anchor
        flight.quick = settings.blob
        let target = anchor.map { flight.prepare(panel, from: $0) }
        // A plain open stops a close still flying, which would otherwise order the reopened bar out.
        if anchor == nil { flight.cancel(); flight.anchor = nil }
        panel.allowsKey = takeKey
        if !takeKey, panel.isKeyWindow { panel.resignKey() }
        panel.orderFrontRegardless()
        if takeKey { panel.makeKey(); model.focusRequest += 1 }
        if let target { flight.launch(panel, to: target) }
        badge.sync()
        output.barChanged()
        // Listening also opens during a run, so the user can steer it by voice; scripted opens never listen.
        if takeKey, listen ?? settings.listenOnOpen, !model.isListening, SpeechInput.hasAudioInput { model.toggleListening() }
    }

    /// Closes the bar; one opened from the Dock flies back into the Dock tile.
    func hide() {
        flight.land(panel) { [panel, weak self] in
            panel.orderOut(nil)
            self?.badge.sync()
            self?.output.barChanged()
        }
    }

    /// The voice key works anywhere: a tap opens the bar and starts voice mode (it stays on until
    /// stopped), or ends it and sends the take in progress; a hold talks until the key is released.
    /// While the bar's task runs, a tap is the Stop button: it stops the task and voice mode; a hold still steers it.
    func watchVoiceKey(_ key: VoiceKey) {
        voiceKey.onTap = { [weak self] in
            guard let self else { return }
            if self.model.phase == .running {
                // A correction take in progress is dropped with the run it was meant for; listening does not restart.
                self.model.stopRunAndVoice()
                return
            }
            self.toggleVoice()
        }
        voiceKey.onHoldStart = { [weak self] in
            guard let self, !self.model.isListening else { return }
            self.beforeHold = (self.isVisible, self.model.text)
            self.startVoice(continuous: false)
        }
        voiceKey.onHoldEnd = { [weak self] in
            guard let self, self.model.isListening else { return }
            self.model.toggleListening()
        }
        // A key pressed during the hold (a slow ⌃C) means it was a shortcut, not speech: drop the
        // take, restore the draft and close the bar if the hold opened it.
        voiceKey.onHoldAbort = { [weak self] in
            guard let self, let before = self.beforeHold else { return }
            self.beforeHold = nil
            if self.model.isListening { self.model.stop() }
            self.model.text = before.text
            if !before.visible, !self.model.isBusy { self.hide() }
        }
        voiceKey.watch(key)
    }

    /// Starts listening, in the bar when it is open. With the blob on nothing comes up for it: the mark in the corner shows it.
    func startVoice(continuous: Bool = true) {
        // During a run the bar stays put away too: a take steers the run.
        if !isVisible, settings.blob || model.phase == .running {
            model.startVoice(continuous: continuous)
            return
        }
        if !isVisible {
            show()
        } else if !panel.isKeyWindow {
            panel.allowsKey = true
            panel.makeKey()
            model.focusRequest += 1
        }
        model.startVoice(continuous: continuous)
    }

    /// Esc stops listening first, then the run; with nothing going on it closes the bar.
    private func escape() {
        if model.isBusy { model.stop() } else { hide() }
    }

    /// ⌘= / ⌘- step the bar's size; 0 (⌘0) puts it back to the design size.
    func scale(by steps: Int) {
        settings.hudScale = steps == 0 ? 1 : HUDScale.stepped(settings.hudScale, by: steps)
    }

    /// The bar, its status row (taller while the Agent menu is open) and one row per other task, times the bar's scale.
    func panelSize(expanded: Bool? = nil, rows: CGFloat? = nil, scale: Double? = nil) -> NSSize {
        let s = CGFloat(scale ?? settings.hudScale)
        let h = Self.size.height + ((expanded ?? model.expanded) ? Self.menuExtra : 0) + (rows ?? TaskBoard.height(for: board.items))
        let w = Self.size.width + ((expanded ?? model.expanded) && model.menuOpen ? 2 * Self.menuSide : 0)
        return NSSize(width: (w * s).rounded(), height: (h * s).rounded())
    }

    /// The top stays put; a new width (a new scale) keeps the bar's horizontal centre.
    private func resize(expanded: Bool? = nil, rows: CGFloat? = nil, scale: Double? = nil) {
        let size = panelSize(expanded: expanded, rows: rows, scale: scale)
        contentScale.set(scale ?? settings.hudScale)
        var f = panel.frame
        guard abs(f.height - size.height) > 0.5 || abs(f.width - size.width) > 0.5 else { return }
        f.origin.x = f.midX - size.width / 2
        f.origin.y = f.maxY - size.height
        f.size = size
        // A larger bar at the edge of its screen stays whole; an open menu's extra room is no part of it.
        if scale != nil, !model.expanded, let vf = panel.screen?.visibleFrame {
            f = HUDPlacement.rect(BarMove.clamped(NSPoint(x: f.minX, y: f.maxY), size: size, in: vf), size)
        }
        let corner = NSPoint(x: f.minX, y: f.maxY)
        // A bar the user placed stays centred on its place at the new size, on later opens too. The menu's
        // wider panel is not a new place.
        if let was = placedTopLeft, abs(corner.x - was.x) > 0.5 || abs(corner.y - was.y) > 0.5 {
            placedTopLeft = corner // so noteMove does not take this move for a drag
            if scale != nil, HUDPlacement.saved != nil { HUDPlacement.save(topLeft: corner) }
        }
        panel.setFrame(f, display: true, animate: false)
    }

    /// Where the user last dragged the bar, else top centre of the screen under the pointer (HUDPlacement).
    private func position() {
        let size = panelSize()
        contentScale.set(settings.hudScale)
        let f = HUDPlacement.frame(for: size)
        placedTopLeft = NSPoint(x: f.minX, y: f.maxY)
        panel.setFrame(f, display: true)
    }

    /// Stores the bar's corner after a user drag. Moves made by position(), resize() (the top stays) and the
    /// Dock flight are skipped.
    private func noteMove() {
        guard panel.isVisible, !flight.isFlying else { return }
        let corner = NSPoint(x: panel.frame.minX, y: panel.frame.maxY)
        if let placed = placedTopLeft, abs(placed.x - corner.x) < 0.5, abs(placed.y - corner.y) < 0.5 { return }
        if settings.barLocked { return } // not a drag: macOS moved the panel, such as off a display that went away
        placedTopLeft = corner
        HUDPlacement.save(topLeft: corner)
    }
}
