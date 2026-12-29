// The rows every Settings page is made of: a control with its name and, under the name, one short explanation in grey. The explanation
// belongs to its control, so no line runs between the two. Also the navy-blue look the pages share: one accent, one header.
import SwiftUI

/// A name with its explanation under it.
struct SettingLabel: View {
    let title: LocalizedStringKey
    var note: LocalizedStringKey?

    init(_ title: LocalizedStringKey, _ note: LocalizedStringKey? = nil) { self.title = title; self.note = note }

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
            if let note { SettingNote(note) }
        }
        .padding(.vertical, note == nil ? 0 : 2)
    }
}

struct SettingNote: View {
    let text: LocalizedStringKey
    init(_ text: LocalizedStringKey) { self.text = text }

    var body: some View {
        Text(text).font(.system(size: 11.5)).foregroundStyle(.secondary).lineSpacing(1.5)
            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
    }
}

/// A switch with its explanation.
struct SettingToggle: View {
    let title: LocalizedStringKey
    var note: LocalizedStringKey?
    @Binding var isOn: Bool

    init(_ title: LocalizedStringKey, _ note: LocalizedStringKey? = nil, isOn: Binding<Bool>) { self.title = title; self.note = note; _isOn = isOn }

    var body: some View {
        Toggle(isOn: $isOn) { SettingLabel(title, note) }.toggleStyle(.switch)
    }
}

/// A slider with its value beside it, all of one width down the page.
struct SettingSlider<Track: View>: View {
    let title: LocalizedStringKey
    var note: LocalizedStringKey?
    var value: String?
    @ViewBuilder var track: Track

    var body: some View {
        LabeledContent {
            HStack(spacing: 10) {
                track.frame(width: 170)
                if let value { Text(verbatim: value).monospacedDigit().foregroundStyle(.secondary).frame(width: 44, alignment: .trailing) }
            }
        } label: { SettingLabel(title, note) }
    }
}

/// A state in words with a coloured dot.
struct StateDot: View {
    let text: String
    let color: Color

    var body: some View {
        HStack(spacing: 6) { Circle().fill(color).frame(width: 8, height: 8); Text(verbatim: text) }
    }
}

extension Color {
    /// Switches, sliders, ticks and links in Settings: the logo's colour.
    static var sky: Color { Color(hex: BrandPalette.azure) }
    /// Words that open something: light enough to read on a dark page.
    static let link = Color(nsColor: NSColor(name: nil) { look in
        NSColor(Color(hex: look.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? BrandPalette.mark.tip : BrandPalette.azure))
    })
}
