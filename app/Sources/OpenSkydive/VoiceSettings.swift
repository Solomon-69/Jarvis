// Settings > Voice: first the voice model cards (VoiceLocalSection: local, built-in and online, to
// download, use, set up or delete), then listen on open, the vocabulary, the rewrite, the voice it
// speaks in (VoicePicker) and point shots.
import SwiftUI

struct VoiceSettingsSection: View {
    @ObservedObject var settings: AppSettings
    @ObservedObject var local = LocalVoiceModels.shared

    var body: some View {
        Group {
        // The models come first: picking one is what this page is for (the command bar's Voice capsule
        // picks among the same ones). Each card holds its own settings (Apple's language).
        VoiceLocalSection(settings: settings, local: local)
        Section("Voice") {
            Toggle("Listen for “Hey Jarvis”", isOn: $settings.wakeWord)
            Text("Say it any time, then what you want. Only this Mac listens, for those two words, and nothing is kept or sent.")
                .font(.caption).foregroundStyle(.secondary)
            Toggle("Start listening when the command bar opens", isOn: $settings.listenOnOpen)
            Toggle("Voice feedback", isOn: $settings.speakReplies)
            Text("It says what it starts, how it goes and the result, in one of this Mac's own voices. Talk over it to interrupt; say \"stop talking\" or use the speaker button in the command bar to turn it off.")
                .font(.caption).foregroundStyle(.secondary)
            VocabularyRow(settings: settings)
            Toggle("Rewrite what I say before sending", isOn: $settings.voiceRewrite)
            Text("The agent's model fixes misheard words against the vocabulary, adds punctuation and drops filler words, in the same call that checks a take is meant for the agent.")
                .font(.caption).foregroundStyle(.secondary)
            LabeledContent("Send after a pause of") {
                HStack {
                    Slider(value: Binding(get: { settings.voicePause }, set: { settings.voicePause = VoicePause.clamp($0) }),
                           in: VoicePause.range, step: VoicePause.step).frame(width: 200)
                    Text(verbatim: String(ui: "\(String(format: "%.1f", settings.voicePause)) s")).monospacedDigit().frame(width: 52, alignment: .trailing)
                }
            }
            Text("In voice mode, what you said is sent once you have stopped talking for this long. Make it longer if a pause to think sends half an instruction, shorter to send sooner.")
                .font(.caption).foregroundStyle(.secondary)
        }
        .id("voice-feedback") // --settings-section voice-feedback (scripted screenshots)
        VoicePicker()
        PointSettingsSection(settings: settings)
        }
    }

}
