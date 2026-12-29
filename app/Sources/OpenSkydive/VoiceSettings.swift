// Settings > Voice: first the voice model cards (VoiceLocalSection: local, built-in and online, to
// download, use, set up or delete), then listen on open, the vocabulary, the rewrite, the voice it
// speaks in (VoicePicker) and point shots.
import SwiftUI

struct VoiceSettingsSection: View {
    @ObservedObject var settings: AppSettings
    @ObservedObject var local = LocalVoiceModels.shared
    @ObservedObject private var wake = WakeWord.shared

    var body: some View {
        Group {
        // The models come first: picking one is what this page is for (the command bar's Voice capsule
        // picks among the same ones). Each card holds its own settings (Apple's language).
        VoiceLocalSection(settings: settings, local: local)
        Section("Voice") {
            SettingToggle("Listen for “Jarvis” and “Hey Jarvis”",
                          "Say either one any time, then what you want. Only this Mac listens, for its name alone, and nothing is kept or sent.", isOn: $settings.wakeWord)
            if !wake.line.isEmpty { Text(verbatim: wake.line).font(.callout).foregroundStyle(.secondary) }
            HearingTestRow(settings: settings)
            if #available(macOS 26, *) { OwnNameRow() }
            SettingToggle("Start listening when the command bar opens", isOn: $settings.listenOnOpen)
            SettingToggle("Voice feedback",
                          "It says what it starts, how it goes and the result, in one of this Mac's own voices. Talk over it to interrupt; say \"stop talking\" or use the speaker button in the command bar to turn it off.", isOn: $settings.speakReplies)
            VocabularyRow(settings: settings)
            SettingToggle("Rewrite what I say before sending",
                          "The agent's model fixes misheard words against the vocabulary, adds punctuation and drops filler words, in the same call that checks a take is meant for the agent.", isOn: $settings.voiceRewrite)
            SettingSlider(title: "Send after a pause of",
                          note: "In voice mode, what you said is sent once you have stopped talking for this long. Make it longer if a pause to think sends half an instruction, shorter to send sooner.",
                          value: String(ui: "\(String(format: "%.1f", settings.voicePause)) s")) {
                Slider(value: Binding(get: { settings.voicePause }, set: { settings.voicePause = VoicePause.clamp($0) }), in: VoicePause.range, step: VoicePause.step)
            }
        }
        .id("voice-feedback") // --settings-section voice-feedback (scripted screenshots)
        VoicePicker()
        PointSettingsSection(settings: settings)
        }
    }

}
