// The blob's look: our mark with nothing round it. Only under the pointer it opens to the left; the mark stays put on the right
// while the glass grows out of it, so the eye has one fixed point. Listening and working show as colours travelling round
// the ring.
import AppKit
import SwiftUI

struct BlobView: View {
    @ObservedObject var model: HUDModel
    @ObservedObject var work: WorkState
    @ObservedObject var supervisor: ServiceSupervisor
    @ObservedObject var state: BlobState
    @ObservedObject var settings: AppSettings
    /// Listens in the corner, or opens the bar for typing.
    var talk: () -> Void
    var type: () -> Void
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
            BlobCoil(open: face == .open ? 1 : 0, width: Self.width(model: model, supervisor: supervisor, hovering: true), still: reduceMotion) {
                row(busy)
            } mark: { mark($0, busy) }
        }
        .padding(.top, Blob.inset)
        .padding(.trailing, Blob.inset)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
        .environment(\.layoutDirection, state.opensRight ? .rightToLeft : .leftToRight)
        .animation(.easeInOut(duration: 0.35), value: busy)
        .animation(reduceMotion ? .easeOut(duration: 0.12) : .timingCurve(0.3, 0, 0.15, 1, duration: face == .open ? 0.42 : 0.5), value: face)
        .animation(reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.86), value: model.activity)
        .environment(\.colorScheme, .dark)
    }

    @ViewBuilder private func row(_ busy: Bool) -> some View {
        if busy { busyRow.transition(.opacity) } else { modelRow.transition(.opacity) }
    }

    private var modelRow: some View {
        let name = Self.modelName(supervisor)
        return HStack(spacing: 10) {
            Button(action: type) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: name.title).font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.75)
                    HStack(spacing: 5) {
                        Circle().fill(name.ready ? Color.green : Color(hex: BrandPalette.accent)).frame(width: 6, height: 6)
                        Text(verbatim: name.detail).font(.system(size: 11, weight: .medium)).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .help("Type to Jarvis")
            HStack(spacing: 2) {
                BlobButton(place: 3, symbol: "waveform", help: "Talk to Jarvis", action: talk)
                BlobButton(place: 2, symbol: "keyboard", help: "Type to Jarvis", action: type)
                BlobButton(place: 1, symbol: settings.speakReplies ? "speaker.wave.2" : "speaker.slash", help: settings.speakReplies ? "Stop reading answers aloud" : "Read answers aloud") { model.toggleVoiceFeedback() }
                BlobButton(place: 0, symbol: "gearshape", help: "Settings", action: openSettings)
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
            BlobButton(place: 0, symbol: "gearshape", help: "Settings", action: openSettings)
        }
        .frame(height: Blob.dot)
    }

    private func mark(_ size: CGFloat, _ busy: Bool) -> some View {
        Button(action: talk) {
            LiveOrb(mood: work.on ? .working : busy ? .listening : .rest, still: reduceMotion, claude: BrandTheme.shared.isClaude).frame(width: 56, height: 56).scaleEffect(size)
                .frame(width: Blob.dot, height: Blob.dot)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .help("Talk to Jarvis")
    }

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

private struct BlobButton: View {
    let place: Int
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
        .modifier(Rolls(place: place))
        .onHover { over = $0 }
        .animation(.easeOut(duration: 0.12), value: over)
        .help(help)
    }
}
