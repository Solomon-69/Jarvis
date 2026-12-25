// The choices of onboarding page 2, all the same size.
import SwiftUI

struct BrainOptions: View {
    let chosen: (Assistant?) -> Bool
    let choose: (Assistant?) -> Void
    private let all: [(Assistant?, String?)] = [(.claude, String(ui: "Best results")), (.codex, nil), (.gemini, nil), (nil, String(ui: "Free, works offline"))]

    var body: some View {
        HStack(spacing: 14) {
            ForEach(all.indices, id: \.self) { n in
                BrainColumn(assistant: all[n].0, tag: all[n].1, chosen: chosen(all[n].0)) { choose(all[n].0) }
            }
        }
        .frame(height: 272)
    }
}

/// One choice: the maker's mark, its name, what it takes, and a button. The whole card can be pressed.
struct BrainColumn: View {
    let assistant: Assistant?
    var tag: String? = nil
    let chosen: Bool
    let action: () -> Void
    @State private var hover = false

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 6) {
                    if let assistant { AssistantTile(assistant: assistant, size: 60) } else { BrandTile(symbol: "laptopcomputer", size: 60) }
                    Spacer(minLength: 0)
                    if let tag { EditionTag(title: tag) }
                }
                Text(verbatim: assistant?.title ?? String(ui: "On this Mac"))
                    .font(.system(size: 23, weight: .bold)).tracking(-0.4).foregroundStyle(.white).padding(.top, 20)
                Text(assistant?.line ?? String(ui: "A model you download once. Private, and no sign-in."))
                    .font(.system(size: 14)).foregroundStyle(.white.opacity(0.66))
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).padding(.top, 6)
                Spacer(minLength: 12)
                HStack(spacing: 7) {
                    Text(chosen ? "Continue" : "Choose")
                    if chosen { Image(systemName: "arrow.right") }
                }
                .font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
                .frame(maxWidth: .infinity).frame(height: 40)
                .background(Capsule().fill(chosen || hover ? Onb.accent : Color.white.opacity(0.12)))
            }
            .padding(18)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(RoundedRectangle(cornerRadius: 20).fill(Color(white: hover ? 0.16 : 0.12)))
            .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(chosen ? Onb.accent : Color.white.opacity(0.1), lineWidth: chosen ? 1.5 : 1))
            .contentShape(RoundedRectangle(cornerRadius: 20))
        }
        .buttonStyle(.plain)
        .onHover { hover = $0 }
        .animation(.easeOut(duration: 0.15), value: hover)
        .accessibilityIdentifier("brain-\(assistant?.rawValue ?? "mac")")
    }
}
