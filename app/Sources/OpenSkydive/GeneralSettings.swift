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
            Section("App") {
                SettingToggle("Show Jarvis in the Dock", "Off: Jarvis runs from the menu bar only and leaves the app switcher.", isOn: $settings.showInDock)
                LanguagePicker()
            }
            Section("On the screen") {
                SettingToggle("Small blob in the top-right corner",
                              "On: a small dot that opens when you point at it, and your own pointer does the clicking. Off: the command bar at the top and a named cursor for each agent.",
                              isOn: $settings.blob)
                SettingToggle("It makes room by itself",
                              "On: it lives in the corner, and moves to the nearest free place where an app has something there. Drag it anywhere to keep it there; that turns this off.",
                              isOn: Binding(get: { settings.orbPin == nil }, set: { settings.orbPin = $0 ? nil : Blob.pinHere?() })).disabled(!settings.blob)
                SettingSlider(title: "Mouse speed", note: "How fast the pointer goes to each step while the blob is on. Move the mouse yourself and the pointer is yours; the clicks still land.") {
                    Slider(value: $settings.mouseSpeed, in: 0.5...2).disabled(!settings.blob)
                }
                SettingSlider(title: "Command bar size", note: "Text and size change together. In the bar: ⌘- smaller, ⌘= larger, ⌘0 default; or say \"make the bar smaller\".",
                              value: "\(Int((settings.hudScale * 100).rounded()))%") {
                    Slider(value: $settings.hudScale, in: HUDScale.range, step: HUDScale.step)
                }
                LabeledContent("Command bar position") {
                    Button("Reset to center") { HUDPlacement.move(.to("default")) }
                }
                SettingToggle("Lock position", "On: dragging does not move the command bar. Or just say \"lock your position\", \"move to the top left\" or \"reset to center\".",
                              isOn: $settings.barLocked)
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
                LabeledContent("Version", value: AppVersion.current)
                LabeledContent {
                    Link("The original project", destination: AppVersion.original).foregroundStyle(Color.sky)
                } label: {
                    SettingLabel("Free and open", "A free, sky-blue copy of OpenSkydive by the OpenSkydive contributors, used under the MIT licence. Not affiliated with OpenAI.")
                }
            }
        }
    }
}
