// The small glass pill under the orb while Jarvis listens or works, as Skydive has it: "Listening", the task's name or "Working", and a
// stop button. It says nothing about single actions, and an answer never stands in it (OutputFloat shows those right below).
import AppKit
import Combine
import SwiftUI

private final class LabelPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}
private final class LabelHost<V: View>: NSHostingView<V> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

@MainActor
final class OrbLabel {
    /// The pill, and the gap between it and the orb, whose edge moves a little: its words are never covered.
    static let height: CGFloat = 24, gap: CGFloat = 4
    private static let size = NSSize(width: 340, height: 34)
    private let panel: LabelPanel, scale: PanelScale
    /// The orb's centre (AppKit coordinates) and its radius now.
    private let orb: () -> (NSPoint, CGFloat)
    private var subs = Set<AnyCancellable>(), through: DispatchWorkItem?

    init(model: HUDModel, work: WorkState, state: BlobState, settings: AppSettings, orb: @escaping () -> (NSPoint, CGFloat)) {
        self.orb = orb
        scale = PanelScale(settings.hudScale)
        panel = LabelPanel(contentRect: NSRect(origin: .zero, size: Self.size), styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView], backing: .buffered, defer: false)
        panel.level = .floating
        panel.isFloatingPanel = true
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        panel.contentView = LabelHost(rootView: LocalizedRoot { ScaledContent(scale: self.scale) { OrbLabelView(model: model, work: work, state: state) } })
        // It is there for as long as something goes on, and with the opened orb it makes way for that.
        model.$phase.map { $0 == .running }.combineLatest(model.$isListening, model.$otherRun.map { $0 != nil }, work.$on)
            .map { $0 || $1 || $2 || $3 }.combineLatest(settings.$blob).map { $0 && $1 }.removeDuplicates()
            .sink { [weak self] on in Task { @MainActor in self?.show(on) } }.store(in: &subs)
        settings.$hudScale.removeDuplicates().sink { [weak self] s in Task { @MainActor in self?.scale.set(s); self?.place() } }.store(in: &subs)
    }

    private func show(_ on: Bool) {
        guard on else { return panel.orderOut(nil) }
        place()
        panel.orderFrontRegardless()
    }

    func place() {
        let (c, r) = orb(), s = scale.value, size = NSSize(width: Self.size.width * s, height: Self.size.height * s), f = Blob.screen.frame
        let x = min(max(c.x - size.width / 2, f.minX), f.maxX - size.width)
        panel.setFrame(NSRect(x: x, y: c.y - r - Self.gap * s - size.height, width: size.width, height: size.height), display: true)
        Self.side.x = c.x - (x + size.width / 2)
    }
    /// In a corner the pill keeps to the orb's side of its panel.
    final class Side: ObservableObject { @Published var x: CGFloat = 0 }
    static let side = Side()

    /// The agent acts at `p` (AppKit coordinates): its click goes to the app under the pill.
    func letThrough(_ p: NSPoint) {
        guard panel.isVisible, panel.frame.contains(p) else { return }
        through?.cancel()
        panel.ignoresMouseEvents = true
        let back = DispatchWorkItem { [weak self] in self?.panel.ignoresMouseEvents = false }
        through = back
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.9, execute: back)
    }
}

private struct OrbLabelView: View {
    @ObservedObject var model: HUDModel
    @ObservedObject var work: WorkState
    @ObservedObject var state: BlobState
    @ObservedObject private var side = OrbLabel.side

    private var words: String {
        if model.isListening { return String(ui: "Listening") }
        return model.phase == .running && !model.taskName.isEmpty ? model.taskName : String(ui: "Working")
    }

    var body: some View {
        HStack(spacing: 6) {
            Text(verbatim: words).font(.system(size: 11.5, weight: .medium)).lineLimit(1).contentTransition(.opacity)
            Button { model.isListening || model.phase == .running ? model.stopRunAndVoice() : model.stopEverything() } label: {
                ZStack {
                    Circle().fill(.white)
                    RoundedRectangle(cornerRadius: 1).fill(Color.black.opacity(0.85)).frame(width: 5.5, height: 5.5)
                }.frame(width: 15, height: 15).contentShape(Circle())
            }
            .buttonStyle(.plain).help("Stop").accessibilityLabel("Stop")
        }
        .padding(.leading, 11).padding(.trailing, 5)
        .frame(height: OrbLabel.height)
        .darkGlass(in: Capsule())
        .fixedSize()
        .opacity(state.hovering ? 0 : 1)
        .offset(x: side.x)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .animation(.easeOut(duration: 0.18), value: words)
        .animation(.easeOut(duration: 0.15), value: state.hovering)
        .environment(\.colorScheme, .dark)
    }
}
