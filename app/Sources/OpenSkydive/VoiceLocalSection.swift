// Settings > Voice > Voice models: every model that can hear the user, one card each, filtered by what matters to them. A card says in
// words how good and how quick the model was when it was measured (src/voice/catalog.js), its languages and its size, and has the
// one button to press next: Download (then its progress), Use, or "In use". Apple's language choice opens inside its card. Local
// models are sherpa-onnx models the service downloads and runs (src/voice); the first download also fetches the runtime.
import AppKit
import SwiftUI

struct VoiceLocalSection: View {
    @ObservedObject var settings: AppSettings
    @ObservedObject var local: LocalVoiceModels
    @State private var filter = Filter.all
    @State private var adding = false

    /// The chip filters above the cards; a card shows when it has the chip's trait.
    enum Filter: CaseIterable, Hashable {
        case all, fast, accurate, punctuation, languages
        var symbol: String {
            switch self {
            case .all: return "square.grid.2x2"
            case .fast: return "bolt"
            case .accurate: return "scope"
            case .punctuation: return "quote.opening"
            case .languages: return "globe"
            }
        }
        var title: LocalizedStringKey {
            switch self {
            case .all: return "All"
            case .fast: return "Fast"
            case .accurate: return "Accurate"
            case .punctuation: return "Punctuation"
            case .languages: return "Languages"
            }
        }
    }

    /// How quick is quick: the words come while the user talks, or this many seconds after a sentence of five.
    private static let quick = 0.2
    private static let apple = LocalVoiceModel(id: "apple", name: "Apple dictation", detail: "", languages: ["mul"], size: 0, builtin: true, streaming: true,
                                               punctuation: true, installed: true, state: "", progress: 0)

    func shows(_ m: LocalVoiceModel) -> Bool {
        switch filter {
        case .all: return true
        case .fast: return m.streaming != false || (m.delay ?? 9) <= Self.quick
        case .accurate: return (m.words ?? 0) >= 90
        case .punctuation: return m.punctuation == true
        case .languages: return m.languages.count > 3 || m.languages.contains("mul")
        }
    }

    /// The best of what was asked for first.
    private func ordered(_ list: [LocalVoiceModel]) -> [LocalVoiceModel] {
        switch filter {
        case .fast: return list.sorted { ($0.streaming != false ? 0 : $0.delay ?? 9) < ($1.streaming != false ? 0 : $1.delay ?? 9) }
        case .accurate: return list.sorted { ($0.words ?? 0) > ($1.words ?? 0) }
        default: return list
        }
    }

    private var models: [LocalVoiceModel] { local.list?.models ?? [] }

    var body: some View {
        Section {
            FlowChips(selection: $filter)
            if let problem = local.problem { Text(problem).font(.caption).foregroundStyle(.red) }
        } header: {
            VStack(alignment: .leading, spacing: 4) {
                Text("Voice models").font(.title3.weight(.semibold)).foregroundStyle(.primary)
                Text("Pick the model that hears you. Every one runs on this Mac: private, free, and offline once downloaded.")
                    .font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .textCase(nil)
        }
        // Settings may open before anything else asked for the list, or while the service restarts.
        .onAppear { local.refresh() }
        if shows(Self.apple) { appleCard }
        ForEach(ordered(models.filter(shows))) { localCard($0) }
        if filter == .all {
            Section {
                if adding { VoiceModelAddForm(local: local) { adding = false } } else {
                    HStack {
                        Button("Add model…") { adding = true }
                        Button("Add folder…", action: chooseFolder)
                    }
                }
            } footer: {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Accuracy: how many words were right in real phone calls by different people. A clear microphone does better. Speed: the wait after a sentence of five seconds. Both measured on this kind of Mac.")
                    footer
                }
                .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    // MARK: Cards

    private var appleCard: some View {
        VoiceCard(icon: BrandTile(symbol: "apple.logo"), name: "Apple dictation", tag: String(ui: "Built in"), detail: Text("Words appear as you talk, and it learns your names and terms."),
                  facts: String(ui: "Finds your language by itself · nothing to download · adds punctuation"), selected: settings.speechEngine == "apple") {
            RatingBar(title: "Speed", value: 1, reading: String(ui: "Live, as you talk"))
        } action: {
            VoiceCardButton(selected: settings.speechEngine == "apple") { settings.speechEngine = "apple" }
        } extra: {
            if settings.speechEngine == "apple" {
                Picker("Language", selection: $settings.speechLanguage) {
                    Text("Automatic (finds your language)").tag(SpeechLanguage.automatic)
                    Divider()
                    ForEach(SpeechLanguage.choices, id: \.id) { Text($0.name).tag($0.id) }
                }
                .frame(maxWidth: 360)
            }
        }
    }

    private func localCard(_ m: LocalVoiceModel) -> some View {
        let engine = LocalVoiceModels.prefix + m.id, selected = settings.speechEngine == engine
        return VoiceCard(icon: BrandTile(brand: m.brand, symbol: m.builtin ? "waveform" : "folder"), name: m.displayName, tag: m.badge.map { localizedLookup($0) },
                         detail: Text((try? AttributedString(markdown: m.displayDetail)) ?? AttributedString(m.displayDetail)), facts: facts(m), selected: selected, error: m.error) {
            if let w = m.words { RatingBar(title: "Accuracy", value: Double(w) / 100, reading: String(ui: "\(w) of 100 words right")) }
            if m.streaming != false { RatingBar(title: "Speed", value: 1, reading: String(ui: "Live, as you talk")) }
            else if let d = m.delay { RatingBar(title: "Speed", value: max(0.12, 1 - d / 2), reading: String(ui: "\(String(format: "%.1f", max(0.1, d))) s after you stop")) }
        } action: {
            HStack(spacing: 8) {
                if m.downloading { DownloadPill(progress: m.progress) { local.cancel(m.id) } }
                else if m.installed { VoiceCardButton(selected: selected) { settings.speechEngine = engine } }
                else { PillButton(title: String(ui: "Download"), symbol: "arrow.down", accent: m.recommended == true) { local.install(m.id) } }
                if m.installed || !m.builtin {
                    Menu {
                        Button(m.builtin ? "Delete" : "Remove", role: .destructive) {
                            if selected { settings.speechEngine = "apple" }
                            local.remove(m.id)
                        }
                    } label: { Image(systemName: "ellipsis") }
                    .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
                }
            }
        } extra: { EmptyView() }
    }

    /// "English, French, Spanish and 22 more · 488 MB · adds punctuation"
    private func facts(_ m: LocalVoiceModel) -> String {
        var out = [String]()
        let names = m.languages.map { AppLanguage.locale.localizedString(forLanguageCode: $0) ?? $0 }
        if m.languages.contains("mul") { out.append(String(ui: "About 100 languages")) }
        else if names.count > 4 { out.append(String(ui: "\(names.prefix(3).joined(separator: ", ")) and \(names.count - 3) more languages")) }
        else if !names.isEmpty { out.append(names.joined(separator: ", ")) }
        if m.size > 0 { out.append(Self.megabytes(m.size)) }
        if m.punctuation == true { out.append(String(ui: "adds punctuation")) }
        if !m.builtin { out.append(String(ui: "Added by you")) }
        return out.joined(separator: " · ")
    }

    // MARK: Helpers

    /// The runtime size only once the service has said it (and only while the runtime is still to download).
    private var footer: Text {
        guard let r = local.list?.runtime, r.size > 0, !r.installed else {
            return Text("Local models recognise speech on this computer, with no account and no network once downloaded. Any sherpa-onnx model works: streaming transducer, paraformer or CTC models, and Whisper, SenseVoice or Parakeet, with their tokens.txt.")
        }
        return Text("Local models recognise speech on this computer, with no account and no network once downloaded. Any sherpa-onnx model works: streaming transducer, paraformer or CTC models, and Whisper, SenseVoice or Parakeet, with their tokens.txt. The first download adds the runtime (\(Self.megabytes(r.size))).")
    }

    /// A folder already on disk: the model is used where it is, never copied or deleted.
    private func chooseFolder() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.message = String(ui: "Choose a folder with a sherpa-onnx streaming model (tokens.txt and .onnx files)")
        guard panel.runModal() == .OK, let url = panel.url else { return }
        Task { _ = await local.add(name: url.lastPathComponent, path: url.path) }
    }

    static func megabytes(_ bytes: Int) -> String {
        ByteCountFormatter.string(fromByteCount: Int64(bytes), countStyle: .file)
    }
}
