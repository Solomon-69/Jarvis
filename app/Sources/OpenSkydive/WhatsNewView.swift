// The What's New window: what changed in each version, newest first, from the list the service answers "what's new?" with (News).
// It opens from the menus and jarvis://whats-new, never by itself: versions come often, and a window after each would be in the way.
import SwiftUI

struct WhatsNewView: View {
    let news: [News]
    static let size = NSSize(width: 680, height: 760)

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) {
                header
                ForEach(news) { WhatsNewCard(news: $0) }
            }
            .padding(.horizontal, 32)
            .padding(.top, 40)
            .padding(.bottom, 32)
        }
        .defaultScrollAnchor(.top)
        .background(WindowGlass())
        .frame(width: Self.size.width, height: Self.size.height)
    }

    private var header: some View {
        VStack(spacing: 8) {
            AppIconTile(size: 52)
            Text("What's New").font(.system(size: 24, weight: .bold))
            Text("What we changed in Jarvis, newest first.")
                .font(.system(size: 13)).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.bottom, 12)
    }
}

/// One version: its number, the change in one line, then each change.
struct WhatsNewCard: View {
    let news: News

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(verbatim: news.version)
                    .font(.system(size: 12, weight: .semibold)).monospacedDigit()
                    .foregroundStyle(.white)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(Onb.accent, in: Capsule())
                Text(verbatim: news.line)
                    .font(.system(size: 15, weight: .semibold))
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(news.changes, id: \.self) { change in
                Text(verbatim: change)
                    .font(.system(size: 13)).foregroundStyle(.secondary)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("whats-new-\(news.version)")
    }
}
