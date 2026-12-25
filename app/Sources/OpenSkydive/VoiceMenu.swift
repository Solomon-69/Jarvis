// The Voice capsule at the left of the command bar's status row: a GlassDropdown that picks, with
// checkmarks, the voice input model (Apple on this Mac, or a local model downloaded in Settings) and, for Apple, the
// recognition language. Below the input models, "Voice output" picks the voice the agent speaks in (VoiceOutput.swift).
import SwiftUI

struct VoiceMenu: View {
    @ObservedObject var model: HUDModel
    @ObservedObject var settings = AppSettings.shared
    @ObservedObject var local = LocalVoiceModels.shared
    /// Opens the Settings window (after Settings > Voice is requested).
    var openSettings: () -> Void
    @State private var open = false

    var body: some View {
        GlassDropdown(isOpen: $open, onRoomNeeded: { model.menu("voice", needsRoom: $0) }) {
            HStack(spacing: Pill.spacing) {
                Image(systemName: LocalVoiceModels.modelID(engine: settings.speechEngine) != nil ? "cpu" : "waveform")
                Text(verbatim: title).lineLimit(1)
                PillChevron(open: open).animation(.spring(duration: 0.3), value: open)
            }
        } rows: { dismiss in
            VStack(alignment: .leading, spacing: 0) { rows(dismiss) }
                .padding(6)
                .frame(minWidth: 250, alignment: .leading)
        }
        .onChange(of: model.expanded) { _, e in if !e && open { open = false } }
        .onChange(of: open) { refresh() }
        // `--voice-menu-open` opens the card once after launch, for scripted screenshots.
        .onAppear {
            refresh()
            guard CommandLine.arguments.contains("--voice-menu-open") else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { open = true }
        }
    }

    @ViewBuilder private func rows(_ dismiss: @escaping () -> Void) -> some View {
        header("Voice input model")
        pick(Text("Apple · on this Mac"), "apple", dismiss)
        ForEach(local.installed) { m in
            pick(Text(verbatim: m.displayName), LocalVoiceModels.prefix + m.id, dismiss, detail: Text("Local"))
        }
        GlassMenuRow(title: Text("Download local models…"), checked: false) {
            dismiss()
            showVoiceSettings()
        }
        separator
        header("Voice output")
        VoiceOutputRows(dismiss: dismiss)
        if settings.speechEngine == "apple" {
            separator
            header("Language")
            GlassMenuRow(title: Text("Automatic (follow the input source)"), checked: settings.speechLanguage == SpeechLanguage.automatic) {
                dismiss()
                settings.speechLanguage = SpeechLanguage.automatic
            }
            ForEach(languages, id: \.self) { id in
                GlassMenuRow(title: Text(verbatim: Self.languageName(id)), checked: settings.speechLanguage == id) {
                    dismiss()
                    settings.speechLanguage = id
                }
            }
        }
        separator
        GlassMenuRow(title: Text("Voice settings…"), checked: false) {
            dismiss()
            showVoiceSettings()
        }
    }

    private func pick(_ title: Text, _ engine: String, _ dismiss: @escaping () -> Void, detail: Text? = nil) -> some View {
        GlassMenuRow(title: title, checked: settings.speechEngine == engine, detail: detail) {
            dismiss()
            settings.speechEngine = engine
        }
    }

    /// Chinese and English, plus a fixed language picked in Settings if it is another one.
    private var languages: [String] {
        var ids = ["zh-CN", "en-US"]
        let picked = settings.speechLanguage
        if picked != SpeechLanguage.automatic, !ids.contains(picked) { ids.append(picked) }
        return ids
    }

    private func refresh() {
        local.refresh()
        VoiceOutput.shared.refresh()
    }

    private func showVoiceSettings() {
        SettingsView.request(.voice)
        openSettings()
    }

    /// "Apple", "Apple · Chinese (China)", a local model's name.
    private var title: String {
        if let id = LocalVoiceModels.modelID(engine: settings.speechEngine) {
            guard let m = local.model(id) else { return local.list == nil ? id : String(ui: "Local · removed") }
            return m.installed ? m.displayName : String(ui: "\(m.displayName) · not downloaded")
        }
        guard settings.speechLanguage != SpeechLanguage.automatic else { return "Apple" }
        return "Apple · " + Self.languageName(settings.speechLanguage)
    }

    static func languageName(_ id: String) -> String {
        SpeechLanguage.displayName(Locale(identifier: id))
    }

    private func header(_ title: LocalizedStringKey) -> some View {
        Text(title)
            .font(.system(size: 12, weight: .semibold))
            .foregroundStyle(.secondary)
            .padding(.horizontal, 10)
            .padding(.top, 6)
            .padding(.bottom, 3)
    }

    private var separator: some View {
        Rectangle().fill(Color.white.opacity(0.14)).frame(height: 1).padding(.horizontal, 10).padding(.vertical, 5)
    }
}
