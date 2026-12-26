// The orb itself: our mark with nothing round it. What it shows under the pointer and while it works is the pod (OrbPod). Listening and
// working show as colours travelling round the ring.
import AppKit
import SwiftUI

struct BlobView: View {
    @ObservedObject var model: HUDModel
    @ObservedObject var work: WorkState
    var talk: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let busy = model.phase == .running || model.isListening
        Button(action: talk) {
            LiveOrb(mood: work.on ? .working : busy ? .listening : .rest, still: reduceMotion, claude: BrandTheme.shared.isClaude).frame(width: 56, height: 56)
                .frame(width: Blob.dot, height: Blob.dot)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .help("Talk to Jarvis")
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .animation(.easeInOut(duration: 0.35), value: busy)
        .environment(\.colorScheme, .dark)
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
}
