// Settings > Voice: another name for the assistant, typed by the user. "Jarvis" goes on working beside it.
import SwiftUI

@available(macOS 26, *)
struct OwnNameRow: View {
    @ObservedObject private var training = NameTraining.shared
    @State private var typed = OwnName.current?.name ?? ""
    @State private var kept = OwnName.current?.name

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Another name for it")
                Spacer()
                TextField(String(ui: "Jarvis"), text: $typed).textFieldStyle(.roundedBorder).frame(width: 150).onSubmit(save)
                if kept != nil, typed == kept { Button(String(ui: "Remove")) { training.forget(); kept = nil; typed = "" } }
                else { Button(String(ui: "Use")) { save() }.disabled(OwnName.clean(typed) == nil) }
            }
            Text(verbatim: line).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            if case .learning(let part) = training.state { ProgressView(value: part).controlSize(.small) }
        }
    }

    private func save() {
        guard let name = OwnName.clean(typed) else { return }
        typed = name
        kept = name
        training.learn(name)
    }

    private var line: String {
        switch training.state {
        case .learning: return String(ui: "Learning how the name sounds. You can go on meanwhile.")
        case .done: return String(ui: "Learned. Say the name or “Jarvis”, both work.")
        case .failed: return String(ui: "The name works, but its sound could not be learned. Try again later.")
        case .idle: return kept == nil ? String(ui: "Type a name to call it by. “Jarvis” goes on working, and the app keeps its name.") : String(ui: "Say the name or “Jarvis”, both work.")
        }
    }
}
