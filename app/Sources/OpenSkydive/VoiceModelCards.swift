// Pieces of Settings > Voice > Voice models (VoiceLocalSection): the filter capsules with one highlight that slides between them; the
// card, its rating bars that say what they mean, and its buttons; the white rounded tile with the model maker's official mark
// (app/Resources/Brands, see NOTICE.md) or Apple's; and the "Add model" form.
import AppKit
import SwiftUI

/// A row of filter capsules, symbol first; one blue highlight slides to the chosen one.
struct FlowChips: View {
    @Binding var selection: VoiceLocalSection.Filter
    @Namespace private var space

    var body: some View {
        WrapLayout(spacing: 5) {
            ForEach(VoiceLocalSection.Filter.allCases, id: \.self) { f in
                let on = f == selection
                Button { withAnimation(.spring(duration: 0.32, bounce: 0.15)) { selection = f } } label: {
                    HStack(spacing: 5) { Image(systemName: f.symbol).font(.system(size: 11, weight: .semibold)); Text(f.title) }
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(on ? Color.white : .primary)
                        .padding(.horizontal, 10).frame(height: 28)
                        .background { if on { Capsule().fill(Color(hex: BrandPalette.accent)).matchedGeometryEffect(id: "on", in: space) } }
                        .background(Capsule().fill(Color.primary.opacity(0.07)))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.vertical, 2)
    }
}

/// One model: the maker's mark, its name and a line on it, its ratings, its facts, and the one thing to do with it next.
struct VoiceCard<Ratings: View, Action: View, Extra: View>: View {
    let icon: BrandTile
    let name: String
    let tag: String?
    let detail: Text
    let facts: String
    let selected: Bool
    var error: String? = nil
    @ViewBuilder let ratings: Ratings
    @ViewBuilder let action: Action
    @ViewBuilder let extra: Extra

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 11) {
                HStack(alignment: .center, spacing: 12) {
                    icon
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(verbatim: name).font(.system(size: 14, weight: .semibold))
                            if let tag { BrainTag(text: tag, accent: selected) }
                        }
                        detail.font(.system(size: 12)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 10)
                    action
                }
                HStack(spacing: 24) { ratings }.padding(.leading, 58)
                Text(verbatim: facts).font(.system(size: 11)).foregroundStyle(.secondary).padding(.leading, 58)
                if let error { Text(verbatim: error).font(.caption).foregroundStyle(.red).lineLimit(3) }
                extra
            }
            .padding(.vertical, 4)
        }
        .listRowBackground(selected ? Color(hex: BrandPalette.accent).opacity(0.13) : nil)
    }
}

/// A rating that reads by itself: what is rated, the measured figure in words, and a bar filled that far.
struct RatingBar: View {
    let title: LocalizedStringKey
    let value: Double
    let reading: String

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 8) {
                Text(title).foregroundStyle(.secondary)
                Spacer(minLength: 4)
                Text(verbatim: reading).fontWeight(.semibold).foregroundStyle(.primary)
            }
            .font(.system(size: 11)).lineLimit(1)
            Capsule().fill(Color.primary.opacity(0.1)).frame(height: 5)
                .overlay(alignment: .leading) {
                    GeometryReader { g in
                        Capsule().fill(LinearGradient(colors: [Color(hex: BrandPalette.sky), Color(hex: BrandPalette.azure)], startPoint: .leading, endPoint: .trailing))
                            .frame(width: g.size.width * min(1, max(0, value)))
                    }
                }
        }
        .frame(maxWidth: 200)
        .accessibilityElement(children: .combine)
    }
}

/// Use, or the tick of the model in use.
struct VoiceCardButton: View {
    let selected: Bool
    let use: () -> Void

    var body: some View {
        if selected {
            Label("In use", systemImage: "checkmark.circle.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(OnbStatus.green).fixedSize()
        } else { PillButton(title: String(ui: "Use"), action: use) }
    }
}

/// The Download button while it works: it fills up, says how far it is, and stops when clicked.
struct DownloadPill: View {
    let progress: Double
    let stop: () -> Void

    var body: some View {
        Button(action: stop) {
            HStack(spacing: 6) {
                Text(verbatim: "\(Int(progress * 100))%").font(.system(size: 13, weight: .semibold).monospacedDigit())
                Image(systemName: "xmark").font(.system(size: 9, weight: .bold)).opacity(0.7)
            }
            .foregroundStyle(.primary)
            .frame(width: 104, height: 30)
            .background(alignment: .leading) {
                Color(hex: BrandPalette.accent).opacity(0.55).frame(width: 104 * min(1, max(0.04, progress))).animation(.linear(duration: 0.9), value: progress)
            }
            .background(Color.primary.opacity(0.1))
            .clipShape(Capsule()).contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .help(Text("Stop the download")).accessibilityLabel(Text("Stop the download"))
    }
}

/// Lays its children out left to right and starts a new line when the next one does not fit.
struct WrapLayout: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews)
        return CGSize(width: proposal.width ?? rows.map(\.width).max() ?? 0, height: rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(width: bounds.width, subviews) {
            var x = bounds.minX
            for i in row.items {
                let size = subviews[i].sizeThatFits(.unspecified)
                subviews[i].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row { var items: [Int] = []; var width: CGFloat = 0; var height: CGFloat = 0 }

    private func arrange(width: CGFloat, _ subviews: Subviews) -> [Row] {
        var rows = [Row()]
        for i in subviews.indices {
            let size = subviews[i].sizeThatFits(.unspecified)
            if !rows[rows.count - 1].items.isEmpty, rows[rows.count - 1].width + spacing + size.width > width { rows.append(Row()) }
            var r = rows[rows.count - 1]
            r.width += (r.items.isEmpty ? 0 : spacing) + size.width
            r.height = max(r.height, size.height)
            r.items.append(i)
            rows[rows.count - 1] = r
        }
        return rows
    }
}

/// The white rounded tile at the left of a model card: the maker's mark from the app's Brands
/// resources, or an SF Symbol (Apple's logo, a folder for a model the user added).
struct BrandTile: View {
    var brand: String? = nil
    var symbol: String? = nil

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 11, style: .continuous).fill(.white)
            if let image = brand.flatMap(Self.image) {
                Image(nsImage: image).resizable().interpolation(.high).scaledToFit().padding(5)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            } else {
                Image(systemName: symbol ?? "waveform").font(.system(size: 22, weight: .medium)).foregroundStyle(.black)
            }
        }
        .frame(width: 46, height: 46)
        .overlay(RoundedRectangle(cornerRadius: 11, style: .continuous).strokeBorder(Color.black.opacity(0.08)))
        .compositingGroup()
        .shadow(color: .black.opacity(0.15), radius: 2, y: 1)
    }

    private static func image(_ name: String) -> NSImage? {
        Bundle.main.url(forResource: name, withExtension: "png", subdirectory: "Brands").flatMap(NSImage.init(contentsOf:))
    }
}

/// "Add model": a name, a download link to a model archive and an optional checksum.
struct VoiceModelAddForm: View {
    @ObservedObject var local: LocalVoiceModels
    var done: () -> Void
    @State private var name = ""
    @State private var link = ""
    @State private var checksum = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextField("Name", text: $name, prompt: Text(verbatim: "Paraformer zh-en"))
            TextField("Download link", text: $link, prompt: Text(verbatim: "https://…/model.tar.bz2"))
            TextField("SHA-256 (optional)", text: $checksum)
            HStack {
                Button("Cancel", action: done)
                Button("Add and download") {
                    Task {
                        let url = link.trimmingCharacters(in: .whitespaces), sum = checksum.trimmingCharacters(in: .whitespaces)
                        if await local.add(name: name, url: url, sha256: sum) != nil { done() }
                    }
                }
                .disabled(!link.hasPrefix("http"))
            }
        }
    }
}
