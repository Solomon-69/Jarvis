// The blob's look: our mark in a glass dot that opens to the left. Resting it is only the dot. The mark stays put on the
// right while the glass grows out of it, so the eye has one fixed point.
import AppKit
import SwiftUI

struct BlobView: View {
    @ObservedObject var model: HUDModel
    @ObservedObject var supervisor: ServiceSupervisor
    @ObservedObject var state: BlobState
    var openBar: () -> Void
    var openSettings: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private enum Face: Equatable { case rest, model, busy }

    private static func face(_ model: HUDModel, _ hovering: Bool) -> Face {
        model.phase == .running || model.isListening ? .busy : hovering ? .model : .rest
    }

    /// The glass's width now, also for the panel's hover area (Blob).
    @MainActor static func width(model: HUDModel, supervisor: ServiceSupervisor, hovering: Bool) -> CGFloat {
        switch face(model, hovering) {
        case .rest: return Blob.dot
        case .model:
            let name = modelName(supervisor)
            return Blob.dot + min(max(measure(name.title, 13, .semibold), measure(name.detail, 11, .medium)), 210) + 18 + 10 + 2 * 30 + 6
        case .busy:
            let line = busyLine(model)
            return Blob.dot + min(max(measure(line, 13, .semibold), 60), 250) + 18 + 10 + 30 + (model.isListening ? 34 : 0)
        }
    }

    var body: some View {
        let face = Self.face(model, state.hovering)
        HStack(spacing: 0) {
            Spacer(minLength: 0)
            ZStack(alignment: .trailing) {
                content(face)
                    .padding(.trailing, Blob.dot)
                    .padding(.leading, 18)
                mark(face)
            }
            .frame(width: Self.width(model: model, supervisor: supervisor, hovering: state.hovering), height: Blob.dot, alignment: .trailing)
            // The compositor draws the glass; this fill keeps the blob clickable.
            .background(Capsule().fill(Color.black.opacity(0.01)))
            .clipShape(Capsule())
            .darkGlass(in: Capsule())
            .contentShape(Capsule())
        }
        .padding(.top, Blob.inset)
        .padding(.trailing, Blob.inset)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
        .animation(reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.36, dampingFraction: 0.76), value: face)
        .animation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.86), value: model.activity)
        .environment(\.colorScheme, .dark)
    }

    @ViewBuilder private func content(_ face: Face) -> some View {
        switch face {
        case .rest: EmptyView()
        case .model: modelRow.transition(slide)
        case .busy: busyRow.transition(slide)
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
                BlobButton(symbol: "waveform", help: "Talk to Open Skydive") { model.toggleListening() }
                BlobButton(symbol: "gearshape", help: "Settings", action: openSettings)
            }
        }
        .frame(height: Blob.dot)
    }

    private var busyRow: some View {
        HStack(spacing: 10) {
            if model.isListening { LevelMeter(levels: model.levels).scaleEffect(0.62).frame(width: 24, height: 18) }
            Text(verbatim: Self.busyLine(model)).font(.system(size: 13, weight: .semibold)).lineLimit(1).truncationMode(.head)
                .shimmer(model.phase == .running)
                .contentTransition(.opacity)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button { model.phase == .running ? model.stopRunAndVoice() : model.toggleListening() } label: {
                ZStack {
                    Circle().fill(.white)
                    RoundedRectangle(cornerRadius: 1.5).fill(Color.black.opacity(0.85)).frame(width: 8, height: 8)
                }
                .frame(width: 22, height: 22)
            }
            .buttonStyle(.plain)
            .help("Stop")
        }
        .frame(height: Blob.dot)
    }

    private func mark(_ face: Face) -> some View {
        Button(action: openBar) {
            Image(nsImage: Self.glyph).resizable().frame(width: 34, height: 34)
                .rotationEffect(.degrees(reduceMotion || face == .rest ? 0 : face == .model ? -14 : 0))
                .scaleEffect(reduceMotion || face == .rest ? 1 : 1.07)
                .modifier(Breathing(active: face == .busy && !reduceMotion))
                .frame(width: Blob.dot, height: Blob.dot)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .help("Open the command bar")
    }

    private static let glyph = BrandMark.companionImage(diameter: 128)

    /// The model in use, in the words of the command bar's Agent capsule, and whether it can take a task.
    @MainActor static func modelName(_ s: ServiceSupervisor) -> (title: String, detail: String, ready: Bool) {
        guard let models = s.health?.models, let a = models.agent else { return (String(ui: "Open Skydive"), String(ui: "Starting…"), false) }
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

/// A slow swell of the mark while a task runs. The clock stops with it, so a resting blob costs nothing.
private struct Breathing: ViewModifier {
    var active: Bool
    func body(content: Content) -> some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: !active)) { ctx in
            let t = ctx.date.timeIntervalSinceReferenceDate
            content.scaleEffect(active ? 1 + 0.05 * sin(t * 3.2) : 1).rotationEffect(.degrees(active ? 5 * sin(t * 1.6) : 0))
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
