// One model as a row: its name, how smart and how fast it is, its size, and the one thing to do with it next (download, stop,
// use). Drawn with the system's own text colours, so the same rows sit on the dark welcome page and in Settings.
import SwiftUI

struct BrainRow: View {
    let brain: Brain
    @ObservedObject var brains = Brains.shared

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(verbatim: brain.name).font(.system(size: 14, weight: .semibold)).foregroundStyle(.primary).lineLimit(1)
                    if brain.recommended { BrainTag(text: String(ui: "Best for this Mac"), accent: true) }
                    else if brain.fit == "tight" { BrainTag(text: String(ui: "Tight on this Mac")) }
                }
                Text(brain.own ? brain.detail : localizedLookup(brain.detail)).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(1)
                HStack(spacing: 12) {
                    if brain.smart > 0 {
                        BrainMeter(label: String(ui: "Smart"), value: brain.smart)
                        BrainMeter(label: String(ui: "Fast"), value: brain.fast)
                    }
                    Text(verbatim: "\(brain.maker) · \(brain.gigabytes)").font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1)
                }
                if let error = brain.error { Text(localizedLookup(error)).font(.system(size: 11)).foregroundStyle(.red).fixedSize(horizontal: false, vertical: true) }
            }
            Spacer(minLength: 8)
            BrainAction(brain: brain)
        }
        .contextMenu {
            if brain.installed { Button("Delete from this Mac", role: .destructive) { brains.remove(brain) } }
            Button("Show on Hugging Face") { NSWorkspace.shared.open(URL(string: "https://huggingface.co/\(brain.repo)")!) }
        }
        .accessibilityIdentifier("brain-\(brain.id)")
    }
}

/// Download, the progress with a stop, Use, or a tick for the one in use.
struct BrainAction: View {
    let brain: Brain
    var wide = false
    @ObservedObject private var brains = Brains.shared

    var body: some View {
        Group {
            if brain.downloading {
                HStack(spacing: 8) {
                    ProgressView(value: brain.progress).progressViewStyle(.linear).tint(Color(hex: BrandPalette.accent)).frame(width: wide ? nil : 54)
                    Text(verbatim: "\(Int(brain.progress * 100))%").font(.system(size: 12, weight: .medium).monospacedDigit()).foregroundStyle(.primary).frame(width: 36, alignment: .trailing)
                    Button { brains.cancel(brain) } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 15)).foregroundStyle(.secondary) }
                        .buttonStyle(.plain).help(Text("Stop the download")).accessibilityLabel(Text("Stop the download"))
                }
            } else if brain.running == "loading" {
                HStack(spacing: 6) { ProgressView().controlSize(.small); Text("Loading…").font(.system(size: 12)).foregroundStyle(.secondary) }
            } else if brain.running == "ready" {
                Label("In use", systemImage: "checkmark.circle.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(OnbStatus.green)
            } else if brain.installed {
                pill(String(ui: "Use"), accent: true) { brains.use(brain) }
            } else {
                pill(String(ui: "Download"), accent: brain.recommended) { brains.download(brain) }
            }
        }
        .frame(height: 30)
        .fixedSize(horizontal: !wide, vertical: true)
    }

    private func pill(_ title: String, accent: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.system(size: 13, weight: .semibold)).foregroundStyle(accent ? Color.white : Color.primary)
                .frame(maxWidth: wide ? .infinity : nil).padding(.horizontal, 14).frame(height: 30)
                .background(Capsule().fill(accent ? Color(hex: BrandPalette.accent) : Color.primary.opacity(0.1))).contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

struct BrainTag: View {
    let text: String
    var accent = false

    var body: some View {
        Text(text).font(.system(size: 10.5, weight: .semibold)).foregroundStyle(accent ? Color.white : Color.primary)
            .padding(.horizontal, 7).frame(height: 18)
            .background(Capsule().fill(accent ? Color(hex: BrandPalette.accent) : Color.primary.opacity(0.12))).fixedSize()
    }
}

/// A word and five dots.
struct BrainMeter: View {
    let label: String
    let value: Int

    var body: some View {
        HStack(spacing: 5) {
            Text(label).font(.system(size: 11)).foregroundStyle(.secondary)
            HStack(spacing: 2.5) {
                ForEach(1...5, id: \.self) { i in
                    Circle().fill(i <= value ? Color(hex: BrandPalette.accent) : Color.primary.opacity(0.18)).frame(width: 5, height: 5)
                }
            }
        }
        .fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: "\(label) \(value)/5"))
    }
}

/// A model found on Hugging Face: Download takes the size that suits this Mac; the menu holds the others.
struct FoundRow: View {
    let model: FoundBrain
    @State private var files: FoundFiles?
    @State private var asked = false
    @ObservedObject private var brains = Brains.shared
    private var best: FoundFiles.File? { files?.files.first { $0.file == files?.best } }

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: model.name).font(.system(size: 13, weight: .semibold)).lineLimit(1).truncationMode(.middle)
                Text(verbatim: "\(model.maker) · ↓ \(ModelStatus.short(model.downloads))\(best.map { " · \($0.gigabytes)" } ?? "")").font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 8)
            if let best {
                if best.fit == "no" { Text("Too big for this Mac").font(.system(size: 12)).foregroundStyle(.secondary) } else {
                    Menu {
                        ForEach(files?.files.filter { $0.fit != "no" } ?? []) { f in
                            Button { brains.add(model.repo, f.file) } label: { Text(verbatim: "\(f.quant) · \(f.gigabytes)") }
                        }
                    } label: { Text("Download") } primaryAction: { brains.add(model.repo, best.file) }
                        .menuStyle(.button).fixedSize()
                }
            } else if asked {
                Text("No file for this Mac").font(.system(size: 12)).foregroundStyle(.secondary)
            } else { ProgressView().controlSize(.small) }
        }
        .task { files = await brains.files(model.repo); asked = true }
    }
}
