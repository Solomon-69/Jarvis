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
    var onHover: ((Bool) -> Void)?
    var body: () -> NSRect = { .zero }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    /// Outside the glass a click is for the app below.
    override func hitTest(_ point: NSPoint) -> NSView? { body().contains(convert(point, from: superview)) ? super.hitTest(point) : nil }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.filter { $0.owner === self && $0.options.contains(.activeAlways) }.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .mouseMoved, .activeAlways], owner: self))
    }
    override func mouseEntered(with event: NSEvent) { super.mouseEntered(with: event); note(event) }
    override func mouseMoved(with event: NSEvent) { super.mouseMoved(with: event); note(event) }
    override func mouseExited(with event: NSEvent) { super.mouseExited(with: event); onHover?(false) }
    private func note(_ event: NSEvent) { onHover?(body().contains(convert(event.locationInWindow, from: nil))) }
}

/// What the pod shows now, and where the orb is over it.
final class PodState: ObservableObject {
    @Published var orbX: CGFloat = 0
    @Published var busy = false
    /// The typing bar or an answer hangs in its place.
    @Published var covered = false
    /// The body as drawn, for clicks and the pointer.
    var size: CGSize = .zero
}

struct PodActions { var talk, type, settings: () -> Void }

@MainActor
final class OrbPod {
    /// Room round the pill for its shadow.
    static let margin: CGFloat = 12
    private static let size = NSSize(width: 460, height: 90)
    let state = PodState()
    private let panel: PodPanel, scale: PanelScale, orb: () -> NSPoint
    private var subs = Set<AnyCancellable>(), through: DispatchWorkItem?, leave: DispatchWorkItem?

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
        host.onHover = hover
        host.body = { [weak host] in
            guard let host, state.size.height > 0 else { return .zero }
            let s = scale.value, w = state.size.width * s, h = state.size.height * s, top = Self.margin * s
            return NSRect(x: host.bounds.midX - w / 2 + OrbPod.shift(state.orbX, w / s) * s, y: host.isFlipped ? top : host.bounds.height - top - h, width: w, height: h)
        }
        panel.contentView = host
        model.$phase.map { $0 == .running }.combineLatest(model.$isListening, model.$otherRun.map { $0 != nil }, work.$on)
            .map { $0 || $1 || $2 || $3 }.combineLatest(SoundEar.shared.$rules).map { $0 || !$1.isEmpty }.removeDuplicates().sink { on in Task { @MainActor in state.busy = on } }.store(in: &subs)
        settings.$hudScale.removeDuplicates().sink { [weak self] s in Task { @MainActor in self?.scale.set(s); self?.place() } }.store(in: &subs)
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
        guard panel.isVisible, panel.frame.contains(p) else { return }
        through?.cancel()
        panel.ignoresMouseEvents = true
        let back = DispatchWorkItem { [weak self] in self?.panel.ignoresMouseEvents = false }
        through = back
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.9, execute: back)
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

    private static let widest: CGFloat = 280
    private enum Face: Equatable { case none, buttons, busy }
    private var face: Face { state.covered ? .none : state.busy ? .busy : blob.hovering ? .buttons : .none }
    private var words: String {
        if !model.doing.isEmpty { return model.doing }
        if model.isListening, model.phase != .running { return String(ui: "Listening") }
        if model.phase == .running, !model.taskName.isEmpty { return model.taskName }
        return onlyEar ? ear.line ?? "" : String(ui: "Working")
    }
    /// Nothing goes on but listening for a sound: the stop button ends that.
    private var onlyEar: Bool { !ear.rules.isEmpty && model.phase != .running && !model.isListening && model.otherRun == nil && !work.on }
    /// Shown only when Jarvis cannot take a task: "Claude Code, connected" said nothing.
    private var trouble: String? { let m = BlobView.modelName(supervisor); return m.ready ? nil : m.detail }

    private var body_: CGSize {
        switch face {
        case .none: return .zero
        case .buttons: return CGSize(width: max(164, trouble.map { Self.measure($0, 11) + 32 } ?? 0), height: 38 + (trouble == nil ? 0 : 16))
        case .busy: return CGSize(width: min(Self.measure(words, 13) + 50, Self.widest), height: UnderOrb.height)
        }
    }

    var body: some View {
        let size = body_, on = face != .none
        ZStack { content.id(face).transition(.opacity) }
            .frame(width: on ? size.width : 60, height: on ? size.height : UnderOrb.height)
            .pillGlass()
            .shadow(color: .black.opacity(0.18), radius: 7, y: 3)
            .opacity(on ? 1 : 0)
            .offset(x: OrbPod.shift(state.orbX, size.width))
            .padding(.top, OrbPod.margin)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .animation(.easeOut(duration: still ? 0.1 : 0.18), value: size)
            .onChange(of: size, initial: true) { state.size = size }
            .onChange(of: face == .busy ? words : face == .buttons ? "(buttons)" : "") { _, now in CheckLog.note("pill \(now)") }
    }

    @ViewBuilder private var content: some View {
        switch face {
        case .none: EmptyView()
        case .buttons:
            VStack(spacing: 2) {
                HStack(spacing: 6) {
                    PodButton(symbol: "waveform", help: "Talk to Jarvis", action: actions.talk)
                    PodButton(symbol: "keyboard", help: "Type to Jarvis", action: actions.type)
                    PodButton(symbol: settings.speakReplies ? "speaker.wave.2" : "speaker.slash", help: settings.speakReplies ? "Stop reading answers aloud" : "Read answers aloud") { settings.speakReplies.toggle() }
                    PodButton(symbol: "gearshape", help: "Settings", action: actions.settings)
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
                Button { onlyEar ? ear.stop() : model.isListening || model.phase == .running ? model.stopRunAndVoice() : model.stopEverything() } label: {
                    Image(systemName: "stop.circle.fill").font(.system(size: 18, weight: .medium)).frame(width: 20, height: 20).contentShape(Circle())
                }
                .buttonStyle(.plain).help("Stop").accessibilityLabel("Stop")
            }
            .padding(.leading, 12).padding(.trailing, 7)
        }
    }

    static func measure(_ s: String, _ size: CGFloat) -> CGFloat { ceil((s as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: size, weight: .semibold)]).width) }
}

private struct PodButton: View {
    let symbol: String, help: LocalizedStringKey, action: () -> Void
    @State private var over = false

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 13.5, weight: .semibold)).frame(width: 30, height: 30)
                .background(Circle().fill(Color.primary.opacity(over ? 0.16 : 0))).contentShape(Circle())
        }
        .buttonStyle(.plain)
        .onHover { over = $0 }
        .animation(.easeOut(duration: 0.12), value: over)
        .help(help)
    }
}
