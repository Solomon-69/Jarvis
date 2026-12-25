// The blob's look: our mark in a glass dot. Only under the pointer it opens to the left; the mark stays put on the right
// while the glass grows out of it, so the eye has one fixed point. Listening and working show as a pulse of the dot alone.
import AppKit
import SwiftUI

struct BlobView: View {
    @ObservedObject var model: HUDModel
    @ObservedObject var supervisor: ServiceSupervisor
    @ObservedObject var state: BlobState
    @ObservedObject var settings: AppSettings
    /// Opens the bar: listening, or for typing only.
    var talk: () -> Void
    var type: () -> Void
    var openBar: () -> Void
    var openSettings: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private enum Face: Equatable { case rest, open }

    /// The glass's width now, also for the panel's hover area (Blob).
    @MainActor static func width(model: HUDModel, supervisor: ServiceSupervisor, hovering: Bool) -> CGFloat {
        guard hovering else { return Blob.dot }
        if busy(model) { return Blob.dot + min(max(measure(busyLine(model), 13, .semibold), 90), 250) + 18 + 10 + 2 * 30 + 6 }
        let name = modelName(supervisor)
        return Blob.dot + min(max(measure(name.title, 13, .semibold), measure(name.detail, 11, .medium)), 190) + 18 + 10 + 4 * 30 + 6
    }

    static func busy(_ m: HUDModel) -> Bool { m.phase == .running || m.isListening }

    var body: some View {
        let face: Face = state.hovering ? .open : .rest, busy = Self.busy(model)
        HStack(spacing: 0) {
            Spacer(minLength: 0)
            ZStack(alignment: .trailing) {
                content(face, busy)
                    .padding(.trailing, Blob.dot)
                    .padding(.leading, 18)
                mark(face, busy)
            }
            .frame(width: Self.width(model: model, supervisor: supervisor, hovering: state.hovering), height: Blob.dot, alignment: .trailing)
            // The compositor draws the glass; this fill keeps the blob clickable.
            .background(Capsule().fill(Color.black.opacity(0.01)))
            .clipShape(Capsule())
            .darkGlass(in: Capsule())
            .contentShape(Capsule())
            // Working or listening, the whole dot swells and settles; closed only, so the buttons under the pointer hold still.
            .modifier(Pulse(active: busy && face == .rest, level: model.isListening ? model.levels.last ?? 0 : 0, still: reduceMotion))
        }
        .padding(.top, Blob.inset)
        .padding(.trailing, Blob.inset)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
        .opacity(busy || face == .open ? 1 : 0.45)
        .animation(.easeInOut(duration: 0.35), value: busy)
        .animation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.36, dampingFraction: 0.76), value: face)
        .animation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.86), value: model.activity)
        .environment(\.colorScheme, .dark)
    }

    @ViewBuilder private func content(_ face: Face, _ busy: Bool) -> some View {
        switch (face, busy) {
        case (.rest, _): EmptyView()
        case (.open, false): modelRow.transition(slide)
        case (.open, true): busyRow.transition(slide)
        }
    }

    /// Content comes out from behind the mark, sharpening as it lands.
    private var slide: AnyTransition {
        reduceMotion ? .opacity : .asymmetric(insertion: .modifier(active: Emerge(x: 26, blur: 7, opacity: 0), identity: Emerge(x: 0, blur: 0, opacity: 1)),
                                              removal: .modifier(active: Emerge(x: 14, blur: 5, opacity: 0), identity: Emerge(x: 0, blur: 0, opacity: 1)))
    }

    private var modelRow: some View {
        let name = Self.modelName(supervisor)
        return HStack(spacing: 10) {
            Button(action: openBar) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: name.title).font(.system(size: 13, weight: .semibold)).lineLimit(1).truncationMode(.tail)
                    HStack(spacing: 5) {
                        Circle().fill(name.ready ? Color.green : Color(hex: BrandPalette.accent)).frame(width: 6, height: 6)
                        Text(verbatim: name.detail).font(.system(size: 11, weight: .medium)).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .help("Open the command bar")
            HStack(spacing: 2) {
                BlobButton(symbol: "waveform", help: "Talk to Jarvis", action: talk)
                BlobButton(symbol: "keyboard", help: "Type to Jarvis", action: type)
                BlobButton(symbol: settings.speakReplies ? "speaker.wave.2" : "speaker.slash", help: settings.speakReplies ? "Stop reading answers aloud" : "Read answers aloud") { model.toggleVoiceFeedback() }
                BlobButton(symbol: "gearshape", help: "Settings", action: openSettings)
            }
        }
        .frame(height: Blob.dot)
    }

    private var busyRow: some View {
        HStack(spacing: 10) {
            Text(verbatim: Self.busyLine(model)).font(.system(size: 13, weight: .semibold)).lineLimit(1).truncationMode(.head)
                .shimmer(model.phase == .running)
                .contentTransition(.opacity)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button { model.stopRunAndVoice() } label: {
                ZStack {
                    Circle().fill(.white)
                    RoundedRectangle(cornerRadius: 1.5).fill(Color.black.opacity(0.85)).frame(width: 8, height: 8)
                }
                .frame(width: 22, height: 22)
            }
            .buttonStyle(.plain)
            .help("Stop")
            BlobButton(symbol: "gearshape", help: "Settings", action: openSettings)
        }
        .frame(height: Blob.dot)
    }

    private func mark(_ face: Face, _ busy: Bool) -> some View {
        Button(action: openBar) {
            Image(nsImage: Self.glyph).resizable().frame(width: 47, height: 47)
                .rotationEffect(.degrees(reduceMotion || face == .rest ? 0 : -14))
                .scaleEffect(reduceMotion || face == .rest ? 1 : 1.05)
                .modifier(Breathing(active: busy && !reduceMotion))
                .frame(width: Blob.dot, height: Blob.dot)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .help("Open the command bar")
    }

    private static let glyph = BrandMark.companionImage(diameter: 128)

    /// The model in use, in the words of the command bar's Agent capsule, and whether it can take a task.
    @MainActor static func modelName(_ s: ServiceSupervisor) -> (title: String, detail: String, ready: Bool) {
        guard let models = s.health?.models, let a = models.agent else { return (String(ui: "Jarvis"), String(ui: "Starting…"), false) }
        if a.kind == "none" || (a.kind == "mcp" && a.model == "MCP agent") {
            return (String(ui: "Ready for quick tasks"), String(ui: "Choose a model for the rest"), false)
        }
        if a.kind == "mcp" { return (HUDView.agentTitle(a.model ?? "Claude"), String(ui: "Connected"), true) }
        return (a.model ?? a.provider ?? "", a.kind == "local" ? String(ui: "On this Mac") : String(ui: "Ready"), true)
    }

    static func busyLine(_ m: HUDModel) -> String {
        if m.isListening, !m.text.isEmpty { return m.text }
        if m.phase == .running { return m.activity }
        return String(ui: "Listening")
    }

    private static func measure(_ s: String, _ size: CGFloat, _ weight: NSFont.Weight) -> CGFloat {
        ceil((s as NSString).size(withAttributes: [.font: NSFont.systemFont(ofSize: size, weight: weight)]).width) + 13
    }
}

private struct Emerge: ViewModifier {
    var x: CGFloat, blur: CGFloat, opacity: Double
    func body(content: Content) -> some View { content.offset(x: x).blur(radius: blur).opacity(opacity) }
}

/// The dot's pulse while it listens or works: it swells and settles about once a second, more with the voice it hears. The
/// clock stops with it, so a resting blob costs nothing. With less motion asked for, it only stays solid.
private struct Pulse: ViewModifier {
    var active: Bool, level: CGFloat, still: Bool
    func body(content: Content) -> some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: !active || still)) { ctx in
            let t = ctx.date.timeIntervalSinceReferenceDate
            content.scaleEffect(active && !still ? 1 + 0.07 * (0.5 - 0.5 * cos(t * 2 * .pi / 1.1)) + 0.07 * min(1, level) : 1)
                .animation(.easeOut(duration: 0.12), value: level)
        }
    }
}

/// The mark turns a little from side to side while a task runs.
private struct Breathing: ViewModifier {
    var active: Bool
    func body(content: Content) -> some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: !active)) { ctx in
            content.rotationEffect(.degrees(active ? 6 * sin(ctx.date.timeIntervalSinceReferenceDate * 1.8) : 0))
        }
    }
}

private struct BlobButton: View {
    let symbol: String
    let help: LocalizedStringKey
    let action: () -> Void
    @State private var over = false

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 13, weight: .semibold))
                .frame(width: 28, height: 28)
                .background(Circle().fill(Color.white.opacity(over ? 0.22 : 0)))
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .onHover { over = $0 }
        .animation(.easeOut(duration: 0.12), value: over)
        .help(help)
    }
}
