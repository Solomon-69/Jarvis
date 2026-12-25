// Onboarding page 3 for a brain on this Mac: the model that suits this Mac on the left, every other one on the right, with a
// search over Hugging Face. Downloads run in the service, so the user can go on while one is under way.
import SwiftUI

struct GeekPage: View {
    var next: () -> Void
    @ObservedObject private var brains = Brains.shared
    @State private var query = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 22) {
            OnbColumnHeader(title: String(ui: "Choose a brain"),
                            subtitle: String(ui: "It downloads once, then thinks on this Mac: nothing you say or show leaves it. You can change it at any time."))
            HStack(alignment: .top, spacing: 20) {
                VStack(spacing: 14) {
                    suggestion
                    OnbPrimaryButton(title: brains.recommended?.downloading == true ? String(ui: "Continue while it downloads") : String(ui: "Continue"), wide: true, action: next)
                }
                .frame(width: 360)
                library
            }
        }
        .padding(.top, 60)
        .padding(.horizontal, 48)
        .padding(.bottom, 28)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .onAppear { brains.refresh() }
    }

    @ViewBuilder private var suggestion: some View {
        if let b = brains.recommended {
            OnbCard {
                VStack(alignment: .leading, spacing: 12) {
                    BrainTag(text: String(ui: "Best for this Mac"), accent: true)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: b.name).font(.system(size: 24, weight: .bold)).foregroundStyle(.white)
                        Text(localizedLookup(b.detail)).font(.system(size: 13)).foregroundStyle(Onb.secondary)
                    }
                    HStack(spacing: 16) {
                        BrainMeter(label: String(ui: "Smart"), value: b.smart)
                        BrainMeter(label: String(ui: "Fast"), value: b.fast)
                        Text(verbatim: b.gigabytes).font(.system(size: 11)).foregroundStyle(Onb.secondary)
                    }
                    BrainAction(brain: b, wide: true)
                    if let error = b.error ?? brains.problem { Text(localizedLookup(error)).font(.system(size: 12)).foregroundStyle(.red).fixedSize(horizontal: false, vertical: true) }
                }
            }
        }
    }

    private var library: some View {
        OnbCard(padding: 0) {
            VStack(spacing: 0) {
                BrainSearchField(text: $query).padding(12)
                Divider().opacity(0.4)
                ScrollView {
                    BrainResults(query: query, skipRecommended: true) { row in
                        row.padding(.horizontal, 16).padding(.vertical, 10)
                        Divider().opacity(0.25).padding(.leading, 16)
                    }
                }
                .frame(maxHeight: 384)
                .fixedSize(horizontal: false, vertical: brains.found == nil && query.isEmpty && brains.shown.count < 6)
            }
        }
    }
}

struct BrainSearchField: View {
    @Binding var text: String

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField(text: $text, prompt: Text("Search every model on Hugging Face")) { Text("Search every model on Hugging Face") }.textFieldStyle(.plain).labelsHidden()
            if !text.isEmpty {
                Button { text = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }.buttonStyle(.plain).accessibilityLabel(Text("Clear"))
            }
        }
        .font(.system(size: 13))
        .padding(.horizontal, 10)
        .frame(height: 32)
        .background(RoundedRectangle(cornerRadius: 9).fill(Color.primary.opacity(0.08)))
        .onChange(of: text) { _, t in Brains.shared.look(for: t) }
    }
}

/// The suggestions, or what the search found; `row` dresses each for the page it is on.
struct BrainResults<Row: View>: View {
    let query: String
    var skipRecommended = false
    @ViewBuilder let row: (AnyView) -> Row
    @ObservedObject private var brains = Brains.shared

    var body: some View {
        LazyVStack(spacing: 0) {
            if query.trimmingCharacters(in: .whitespaces).isEmpty {
                ForEach(brains.shown.filter { !(skipRecommended && $0.recommended) }) { b in row(AnyView(BrainRow(brain: b))) }
            } else if brains.searching {
                row(AnyView(HStack { ProgressView().controlSize(.small); Text("Searching…").foregroundStyle(.secondary); Spacer() }))
            } else if let found = brains.found, !found.isEmpty {
                ForEach(found) { m in row(AnyView(FoundRow(model: m))) }
            } else {
                row(AnyView(HStack { Text(brains.problem ?? String(ui: "Nothing found")).foregroundStyle(.secondary); Spacer() }))
            }
        }
    }
}

/// The same library as a section of Settings > Model.
struct BrainsSection: View {
    @ObservedObject private var brains = Brains.shared
    @State private var query = ""

    var body: some View {
        Section {
            BrainSearchField(text: $query)
            BrainResults(query: query) { row in row.padding(.vertical, 7) }
            if let problem = brains.problem { Text(problem).font(.caption).foregroundStyle(.red) }
        } header: { Text("Brains on this Mac") } footer: {
            Text("They download straight from Hugging Face, and then need no internet. Delete one with a right-click.").font(.caption).foregroundStyle(.secondary)
        }
        .onAppear { brains.refresh() }
    }
}
