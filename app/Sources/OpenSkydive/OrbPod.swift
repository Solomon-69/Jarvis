// The pill under the orb, as Skydive has it: a plain glass capsule that touches the orb. While Jarvis listens or works it holds the words for
// it and a stop button, under the pointer the four buttons. Nothing else stands beside the orb.
import AppKit
import Combine
import SwiftUI

private final class PodPanel: NSPanel {
    override func constrainFrameRect(_ frame: NSRect, to screen: NSScreen?) -> NSRect { frame }
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}
private final class PodHost<V: View>: NSHostingView<V> {
    /// The pointer moved over the panel.
    var moved: (() -> Void)?
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.filter { $0.owner === self && $0.options.contains(.activeAlways) }.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .mouseMoved, .activeAlways], owner: self))
    }
    override func mouseEntered(with event: NSEvent) { super.mouseEntered(with: event); moved?() }
    override func mouseMoved(with event: NSEvent) { super.mouseMoved(with: event); moved?() }
    override func mouseExited(with event: NSEvent) { super.mouseExited(with: event); moved?() }
}

/// What the pod shows now, and where the orb is over it.
final class PodState: ObservableObject {
    @Published var orbX: CGFloat = 0
    @Published var busy = false
    @Published var speaking = false
    /// The button the pointer is over, counted from the left.
    @Published var lit: Int?
    /// The typing bar or an answer hangs in its place.
    @Published var covered = false
    /// The body as drawn, for clicks and the pointer.
    var size: CGSize = .zero { didSet { if size != oldValue { changed?() } } }
    var changed: (() -> Void)?
    /// The pill is under the orb, or on its way there.
    var isOut = false { didSet { if isOut != oldValue { turned?() } } }
    var turned: (() -> Void)?
}

struct PodActions { var talk, type, settings: () -> Void }

@MainActor
final class OrbPod {
    /// Room round the pill for its shadow.
    static let margin: CGFloat = 12
    private static let size = NSSize(width: 460, height: 90)
    let state = PodState()
    private let panel: PodPanel, scale: PanelScale, orb: () -> NSPoint
    private var subs = Set<AnyCancellable>(), solid: SolidWhere!

    init(model: HUDModel, work: WorkState, blob: BlobState, settings: AppSettings, supervisor: ServiceSupervisor, actions: PodActions, orb: @escaping () -> NSPoint, hover: @escaping (Bool) -> Void) {
        self.orb = orb
        scale = PanelScale(settings.hudScale)
        panel = PodPanel(contentRect: NSRect(origin: .zero, size: Self.size), styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView], backing: .buffered, defer: false)
        panel.level = .floating
        panel.isFloatingPanel = true
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        let state = state, scale = scale
        let host = PodHost(rootView: LocalizedRoot { ScaledContent(scale: scale) { OrbPodView(model: model, work: work, supervisor: supervisor, settings: settings, blob: blob, state: state, actions: actions) } })
        host.moved = { [weak self] in self?.solid.look() }
        panel.contentView = host
        solid = SolidWhere(panel, body: { [weak panel] p in
            guard let panel, panel.isVisible else { return false }
            return Self.drawn(panel, state, scale.value).contains(p)
        }, over: hover, at: { [weak panel] p in
            let on = p.flatMap { p in panel.flatMap { PodRow.button(at: p, pill: Self.drawn($0, state, scale.value), scale: scale.value) } }
            if state.lit != on { state.lit = on }
        })
        let onStop: (NSPoint, String) -> Bool = { [weak self, weak panel] p, way in
            guard let self, let panel, panel.isVisible, state.busy, self.stops.contains(p, now: Self.stopZone(self.area, scale.value)) else { return false }
            CheckLog.note("stop: \(way)")
            Self.stop(model)
            return true
        }
        solid.missed = { _ = onStop($0, "caught a press that went through") }
        solid.pressed = { onStop($0, "pressed") }
        state.changed = { [weak self] in DispatchQueue.main.async {
            guard let self else { return }
            self.stops.note(Self.stopZone(self.area, scale.value))
            self.solid.look()
        } }
        model.$phase.map { $0 == .running }.combineLatest(model.$isListening, model.$otherRun.map { $0 != nil }, work.$on)
            .map { $0 || $1 || $2 || $3 }.combineLatest(SoundEar.shared.$rules, SpeechOutput.shared.speaking).map { $0 || !$1.isEmpty || $2 }.removeDuplicates().sink { on in Task { @MainActor in state.busy = on } }.store(in: &subs)
        SpeechOutput.shared.speaking.removeDuplicates().sink { on in Task { @MainActor in state.speaking = on } }.store(in: &subs)
        settings.$hudScale.removeDuplicates().sink { [weak self] s in Task { @MainActor in self?.scale.set(s); self?.place() } }.store(in: &subs)
    }

    /// Where the stop button was during the last moments.
    private var stops = RecentPlaces()

    /// The body on the screen; empty while it is in the orb.
    var area: NSRect { panel.isVisible ? Self.drawn(panel, state, scale.value) : .zero }
    private static func drawn(_ panel: NSPanel, _ state: PodState, _ s: CGFloat) -> NSRect {
        guard state.size.height > 0 else { return .zero }
        let w = state.size.width * s, h = state.size.height * s, f = panel.frame
        return NSRect(x: f.midX - w / 2 + shift(state.orbX, w / s) * s, y: f.maxY - margin * s - h, width: w, height: h)
    }

    /// The end of the pill that holds the stop button, and a little beside it: the pill grows and shrinks with its words while a hand is on its way.
    static func stopZone(_ area: NSRect, _ s: CGFloat) -> NSRect {
        area.isEmpty ? .zero : NSRect(x: area.maxX - 34 * s, y: area.minY - 3 * s, width: 40 * s, height: area.height + 6 * s)
    }

    /// The stop button: ends listening for a sound when nothing else goes on, else the task and the listening.
    static func stop(_ model: HUDModel) {
        let ear = SoundEar.shared
        if !ear.rules.isEmpty, model.phase != .running, !model.isListening, model.otherRun == nil { ear.stop(); return }
        CheckLog.note("stop pressed")
        model.isListening || model.phase == .running ? model.stopRunAndVoice() : model.stopEverything()
    }

    /// There as long as the orb is, right behind it.
    func show(_ on: Bool, behind orb: NSWindow) {
        guard on else { return panel.orderOut(nil) }
        place()
        panel.orderFrontRegardless()
        orb.orderFrontRegardless()
    }

    func place() {
        let c = orb(), s = scale.value, size = NSSize(width: Self.size.width * s, height: Self.size.height * s), f = Blob.screen.frame
        let x = min(max(c.x - size.width / 2, f.minX), f.maxX - size.width)
        panel.setFrame(NSRect(x: x, y: c.y - (UnderOrb.begins - Self.margin) * s - size.height, width: size.width, height: size.height), display: true)
        state.orbX = (c.x - (x + size.width / 2)) / s
    }

    /// In a corner the body stays on the screen while the orb is near its edge.
    static func shift(_ orbX: CGFloat, _ width: CGFloat) -> CGFloat { UnderOrb.shift(orbX, width, in: size.width) }

    /// The agent acts at `p` (AppKit coordinates): its click goes to the app under the pod.
    func letThrough(_ p: NSPoint) {
        // Only a click on the pill itself: letting go for every click near it left the stop button dead for as long as Jarvis worked up there.
        if panel.isVisible, area.insetBy(dx: -2, dy: -2).contains(p) { solid.letThrough() }
    }
}

private struct OrbPodView: View {
    @ObservedObject var model: HUDModel
    @ObservedObject var work: WorkState
    @ObservedObject var supervisor: ServiceSupervisor
    @ObservedObject var settings: AppSettings
    @ObservedObject var blob: BlobState
    @ObservedObject var state: PodState
    @ObservedObject private var ear = SoundEar.shared
    let actions: PodActions
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.colorScheme) private var scheme

    /// What the pill holds: it stays until the pill is back in the orb. `out`: it is under the orb, or on its way there.
    @State private var shown: Face = .none
    @State private var out = false
    @State private var closed = Date.distantPast
    @State private var pressed = false

    private static let widest: CGFloat = 280
    /// Corner within corner: the round light of a button lies as far from the end of the pill as from its top and bottom, so both curves share one centre.
    private static let gap = PodRow.gap, between = PodRow.between, buttonsWide = PodRow.wide
    private enum Face: Equatable { case none, buttons, busy }
    private var face: Face { state.covered ? .none : state.busy ? .busy : blob.hovering ? .buttons : .none }
    private var words: String {
        switch StatusWord.now(doing: !model.doing.isEmpty, running: model.phase == .running, speaking: state.speaking, listening: model.isListening, onlyEar: onlyEar) {
        case .doing: return model.doing
        case .speaking: return String(ui: "Speaking")
        case .listening: return String(ui: "Listening")
        case .ear: return ear.line ?? ""
        case .working: return String(ui: "Working")
        }
    }
    /// Nothing goes on but listening for a sound: the stop button ends that.
    private var onlyEar: Bool { !ear.rules.isEmpty && model.phase != .running && !model.isListening && model.otherRun == nil && !work.on }
    /// Shown only when Jarvis cannot take a task: "Claude Code, connected" said nothing.
    private var trouble: String? { let m = BlobView.modelName(supervisor); return m.ready ? nil : m.detail }

    private var body_: CGSize {
        switch shown {
        case .none: return .zero
        case .buttons: return CGSize(width: max(Self.buttonsWide, trouble.map { Self.measure($0, 11) + 32 } ?? 0), height: PodButton.size + 2 * Self.gap + (trouble == nil ? 0 : 16))
        case .busy: return CGSize(width: min(Self.measure(words, 13) + 50, Self.widest), height: UnderOrb.height)
        }
    }

    var body: some View {
        let size = body_, aside = OrbPod.shift(state.orbX, size.width)
        ZStack { content.id(shown).transition(.opacity) }
            .frame(width: size.width, height: size.height)
            .clipShape(Capsule())
            .pillGlass()
            .shadow(color: .black.opacity(0.18), radius: 7, y: 3)
            .animation(.easeOut(duration: still ? 0.1 : 0.18), value: size)
            .growsOutOfOrb(out, size: size, orbX: state.orbX - aside, still: still)
            .offset(x: aside)
            .padding(.top, OrbPod.margin)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .onChange(of: face, initial: true) { turn(to: face) }
            .onChange(of: out ? size : .zero, initial: true) { state.size = out ? size : .zero }
            .onChange(of: face == .busy ? words : face == .buttons ? "(buttons)" : "") { _, now in CheckLog.note("pill \(now)") }
    }

    /// Out of the orb, back into it, or from one content to the other while it is out.
    private func turn(to face: Face) {
        state.isOut = face != .none
        guard face != .none else { closed = Date(); out = false; return }
        if !out, Date().timeIntervalSince(closed) > GrowsOutOfOrb.time { // in the orb: it holds the new content before anything of it shows
            var at = Transaction()
            at.disablesAnimations = true
            withTransaction(at) { shown = face }
        } else { shown = face }
        out = true
    }

    @ViewBuilder private var content: some View {
        switch shown {
        case .none: EmptyView()
        case .buttons:
            VStack(spacing: 2) {
                HStack(spacing: Self.between) {
                    PodButton(symbol: "waveform", over: state.lit == 0, help: "Talk to Jarvis", action: actions.talk)
                    PodButton(symbol: "keyboard", over: state.lit == 1, help: "Type to Jarvis", action: actions.type)
                    PodButton(symbol: settings.speakReplies ? "speaker.wave.2" : "speaker.slash", over: state.lit == 2, help: settings.speakReplies ? "Stop reading answers aloud" : "Read answers aloud") { settings.speakReplies.toggle() }
                    PodButton(symbol: "gearshape", over: state.lit == 3, help: "Settings", action: actions.settings)
                }
                if let trouble { Text(verbatim: trouble).font(.system(size: 11, weight: .medium)).foregroundStyle(.red).lineLimit(1) }
            }
        case .busy:
            HStack(spacing: 7) {
                // The words change at once and never reach over the edge while the pill grows or shrinks to them.
                Text(verbatim: words).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                    .shadow(color: .black.opacity(scheme == .dark ? 0.3 : 0), radius: 1.5) // glass over a white page is light
                    .fixedSize(horizontal: Self.measure(words, 13) + 50 <= Self.widest, vertical: false)
                    .contentTransition(.opacity).animation(.easeOut(duration: 0.07), value: words)
                    .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading).clipped()
                // At the press and not at the release: the words change while the finger is down, the pill moves, and the button was gone from under it.
                Image(systemName: "stop.circle.fill").font(.system(size: 18, weight: .medium)).frame(width: 20, height: 20)
                    .contentShape(Rectangle().inset(by: -8))
                    .gesture(DragGesture(minimumDistance: 0).onChanged { _ in press() }.onEnded { _ in pressed = false })
                    .help("Stop").accessibilityElement().accessibilityLabel("Stop").accessibilityAddTraits(.isButton).accessibilityAction { OrbPod.stop(model) }
            }
            .padding(.leading, 12).padding(.trailing, 7)
        }
    }

    private func press() {
        guard !pressed else { return }
        pressed = true
        OrbPod.stop(model)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { pressed = false } // the pill may go before the finger does
    }

    static func measure(_ s: String, _ size: CGFloat) -> CGFloat { ceil((s as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: size, weight: .semibold)]).width) }
}

private struct PodButton: View {
    static let size = PodRow.size
    /// `over` comes from the pointer check that keeps the bar open (SolidWhere). SwiftUI's own onHover stays silent in a panel that lets the mouse
    /// through until the pointer is over it: the light behind the button never came.
    let symbol: String, over: Bool, help: LocalizedStringKey, action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 13.5, weight: .semibold)).frame(width: Self.size, height: Self.size)
                .background(Circle().fill(Color.primary.opacity(over ? 0.16 : 0))).contentShape(Circle())
        }
        .buttonStyle(.plain)
        .animation(.easeOut(duration: 0.12), value: over)
        .help(help)
    }
}
