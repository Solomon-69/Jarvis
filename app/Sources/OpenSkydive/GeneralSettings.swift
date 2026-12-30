// Settings > General: how Jarvis sits on the Mac, what is on the screen while it works, its answers, and about.
import SwiftUI

struct GeneralSettings: View {
    @ObservedObject var settings = AppSettings.shared

    /// The slider moves whole seconds; the setting is an Int. No step: 58 tick marks would crowd the track.
    private var messageSeconds: Binding<Double> {
        Binding(get: { Double(settings.messageSeconds) },
                set: { settings.messageSeconds = OutputExpiry.clamp(Int($0.rounded())) })
    }

    var body: some View {
        SettingsPage(pane: .general) {
            UpdateSection()
            Section("App") {
                SettingToggle("Show Jarvis in the Dock", "Off: Jarvis runs from the menu bar only and leaves the app switcher.", isOn: $settings.showInDock)
                LanguagePicker()
            }
            Section("On the screen") {
                SettingToggle("Small blob at the top of the screen",
                              "On: a small dot that opens when you point at it. Off: the command bar at the top and a named cursor for each agent.",
                              isOn: $settings.blob)
                SettingToggle("A pointer of its own", "Jarvis shows where it works with its own pointer, and your mouse stays yours. Off: it moves the Mac's pointer.", isOn: $settings.ownPointer)
                    .disabled(!settings.blob)
                SettingSlider(title: "Mouse speed", note: "How fast the pointer goes to each step while the blob is on.") {
                    Slider(value: $settings.mouseSpeed, in: 0.5...2).disabled(!settings.blob)
                }
                SettingSlider(title: "Command bar size", note: "Text and size change together. In the bar: ⌘- smaller, ⌘= larger, ⌘0 default; or say \"make the bar smaller\".",
                              value: "\(Int((settings.hudScale * 100).rounded()))%") {
                    Slider(value: $settings.hudScale, in: HUDScale.range, step: HUDScale.step)
                }
                if settings.blob {
                    Picker(selection: $settings.barPlace) {
                        Text("At the top").tag("top")
                        Text("In the middle").tag("middle")
                        if settings.barPlace == "own" { Text("Where I asked for it").tag("own") }
                    } label: { SettingLabel("Command bar position", "It always opens in the same place, also after you dragged it.") }
                } else {
                    LabeledContent("Command bar position") {
                        Button("Reset to center") { HUDPlacement.move(.to("default")) }
                    }
                }
                SettingToggle("Lock position", "On: dragging does not move the command bar. Or just say \"lock your position\", \"move to the top left\" or \"reset to center\".",
                              isOn: $settings.barLocked)
            }
            Section("Windows and apps") {
                SettingToggle("Clear the screen for each task", "Only the app being worked in is to be seen. The others are hidden and closed after the task, except where that would lose or stop something: unsaved words, a download, music or a call.", isOn: $settings.clearStage)
                    .onChange(of: settings.clearStage) { settings.applyClearStage() }
                SettingToggle("Hide the Dock while Jarvis runs", "More room for your windows. It comes up when the pointer is at its edge, and stays again as soon as Jarvis quits.", isOn: $settings.hideDock)
                SettingToggle("Finish PolyTrack races", "Off: Jarvis stops before the finish line. On: every finished run goes on the game's public list under the name set in the game. Put \"bot\" in that name. The game's rules forbid software players, so runs can be removed and your internet address blocked.", isOn: $settings.finishRaces)
                    .onChange(of: settings.finishRaces) { settings.applyFinishRaces() }
                Picker(selection: $settings.appLimit) {
                    Text("Automatic for this Mac").tag(0)
                    ForEach([3, 4, 5, 6, 8, 10, 12, 16, 20], id: \.self) { Text("\($0)").tag($0) }
                } label: {
                    SettingLabel("Apps open at once", "At the limit Jarvis hides, and later closes, only apps it opened itself, never yours and never unsaved work. An app you ask for always opens.")
                }
                .onChange(of: settings.appLimit) { settings.applyAppLimit() }
            }
            Section("Answers") {
                SettingSlider(title: "Messages disappear after",
                              note: "A finished task's result fades after this time. Pointing at it keeps it; results that ask you to act stay until you close them. Missed one? Say \"say that again\".",
                              value: "\(settings.messageSeconds) s") {
                    Slider(value: messageSeconds, in: Double(OutputExpiry.range.lowerBound)...Double(OutputExpiry.range.upperBound))
                }
                SettingToggle("Show results under the command bar",
                              "Where you look: under the bar, or under its mark while it works. Off: next to where the task acted.", isOn: $settings.resultsAtBar)
            }
            Section("About") {
                LabeledContent {
                    Link("The original project", destination: AppVersion.original).foregroundStyle(Color.link)
                } label: {
                    SettingLabel("Free and open", "A free, navy-blue copy of OpenSkydive by the OpenSkydive contributors, used under the MIT licence. Not affiliated with OpenAI.")
                }
            }
        }
    }
}
