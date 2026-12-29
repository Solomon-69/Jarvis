// The Settings sidebar: the app row on top, close under it the panes in groups with their drawn icons (rows of our own, because a List
// keeps a whole empty row between groups). Also the page frame every pane uses: a large heading (icon, title, one sentence) above the
// pane's grouped form.
import SwiftUI

struct SettingsSidebar: View {
    @ObservedObject var supervisor: ServiceSupervisor
    @Binding var selection: SettingsPane
    @Binding var query: String

    @FocusState private var focused: Bool

    var body: some View {
        // No ScrollView: under the title bar of a split view it draws its rows a title bar's inset lower than it hit-tests them, so the line below the
        // pointer lit up and opened (29 Dec 2026). All panes fit in the window, whose height is fixed.
        VStack(alignment: .leading, spacing: 2) {
            search.padding(.bottom, 8)
            if query.isEmpty { SidebarRow(selected: false, tall: true) { selection = .service } content: { appRow }.padding(.bottom, 6) }
            ForEach(Array(groups.enumerated()), id: \.offset) { index, group in
                ForEach(group) { pane in
                    SidebarRow(selected: selection == pane) { selection = pane } content: {
                        HStack(spacing: 9) { SettingsIcon(pane: pane, size: 22); Text(pane.title).font(.system(size: 13, weight: selection == pane ? .semibold : .regular)) }
                    }
                    .accessibilityAddTraits(selection == pane ? .isSelected : [])
                }
                if index < groups.count - 1 { Color.clear.frame(height: 9).accessibilityHidden(true) }
            }
            if groups.isEmpty { Text("No results for “\(query)”").foregroundStyle(.secondary).padding(10) }
        }
        .padding(.horizontal, 10).padding(.top, 2).padding(.bottom, 12)
        .frame(maxHeight: .infinity, alignment: .top)
        .focusable().focused($focused).focusEffectDisabled()
        .onMoveCommand { way in
            let all = groups.flatMap { $0 }
            guard let i = all.firstIndex(of: selection), way == .up || way == .down else { return }
            selection = all[min(max(i + (way == .down ? 1 : -1), 0), all.count - 1)]
        }
        .animation(.snappy(duration: 0.22), value: selection)
    }

    /// A field of our own: the system's one needs a List.
    private var search: some View {
        HStack(spacing: 7) {
            Image(systemName: "magnifyingglass").font(.system(size: 12, weight: .medium)).foregroundStyle(.secondary)
            TextField("Search", text: $query).textFieldStyle(.plain).font(.system(size: 13))
            if !query.isEmpty {
                Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }.buttonStyle(.plain).accessibilityLabel("Clear")
            }
        }
        .padding(.horizontal, 10).frame(height: 30)
        .background(Capsule().fill(Color.primary.opacity(0.08)))
    }

    private var groups: [[SettingsPane]] {
        SettingsPane.groups.map { $0.filter { $0.matches(query) } }.filter { !$0.isEmpty }
    }

    /// The app in place of System Settings' account row: icon, name, service state. Selecting it opens Service.
    private var appRow: some View {
        HStack(spacing: 10) {
            AppIconTile(size: 30)
            VStack(alignment: .leading, spacing: 1) {
                Text(verbatim: "Jarvis").font(.system(size: 13, weight: .semibold))
                Text(serviceLine).font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(1)
            }
        }
        .padding(.vertical, 3)
    }

    private var serviceLine: String {
        let version = supervisor.health?.version.map { " · v\($0)" } ?? ""
        switch supervisor.mode {
        case .probing: return String(ui: "Service starting…")
        case .starting: return String(ui: "Service starting…")
        case .external, .owned: return String(ui: "Service running") + version
        case .down: return String(ui: "Service stopped")
        }
    }
}

/// One line of the sidebar: a rounded field that answers the pointer and is filled while its page is open.
private struct SidebarRow<Content: View>: View {
    let selected: Bool
    var tall = false
    let action: () -> Void
    @ViewBuilder var content: Content
    @State private var hover = false

    var body: some View {
        Button(action: action) {
            content.frame(maxWidth: .infinity, minHeight: tall ? 40 : 32, alignment: .leading).padding(.horizontal, 8)
                .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(selected ? Color(hex: BrandPalette.azure).opacity(0.28) : Color.primary.opacity(hover ? 0.07 : 0)))
                .contentShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        }
        .buttonStyle(.plain)
        .onHover { hover = $0 }
        .animation(.easeOut(duration: 0.12), value: hover)
    }
}

/// A pane's page: the heading, then the pane's sections in one grouped form on the window glass.
struct SettingsPage<Content: View>: View {
    let pane: SettingsPane
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 0) {
            SettingsPageHeader(pane: pane).padding(.horizontal, 26).padding(.bottom, 4)
            ScrollViewReader { proxy in
                Form {
                    content.buttonStyle(PillStyle())
                }
                .formStyle(.grouped)
                .scrollContentBackground(.hidden)
                .task {
                    // `--settings-section <id>` scrolls to that section once (scripted screenshots, e.g. "voices").
                    guard let i = CommandLine.arguments.firstIndex(of: "--settings-section"), i + 1 < CommandLine.arguments.count else { return }
                    // Again as the page fills in (model cards and the voice list load after the window opens).
                    for delay in [1, 2, 2, 3] {
                        try? await Task.sleep(for: .seconds(delay))
                        proxy.scrollTo(CommandLine.arguments[i + 1], anchor: .top)
                    }
                }
            }
        }
        // The window is glass; behind the words the page is nearly solid, so they read well over any wallpaper.
        .background(PageSky().ignoresSafeArea())
    }
}

struct SettingsPageHeader: View {
    let pane: SettingsPane

    var body: some View {
        HStack(spacing: 14) {
            SettingsIcon(pane: pane, size: 54)
            VStack(alignment: .leading, spacing: 2) {
                Text(pane.title).font(.system(size: 26, weight: .bold, design: .rounded))
                Text(pane.summary).font(.system(size: 12.5)).foregroundStyle(.secondary).lineLimit(2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 5)
        .frame(height: 74) // a fixed height: a sentence that asks for its own made the page taller than the window, and all of it slid up
    }
}

/// Behind a page: the window's own colour with a breath of the logo's sky falling from the top, gone before the first settings.
private struct PageSky: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let on = scheme == .dark ? 0.26 : 0.30
        Color(nsColor: .windowBackgroundColor).opacity(0.96)
            .overlay(alignment: .top) {
                LinearGradient(colors: [Color(hex: BrandPalette.sky).opacity(on), Color(hex: BrandPalette.azure).opacity(on * 0.45)],
                               startPoint: .leading, endPoint: .trailing)
                    .mask(LinearGradient(colors: [.black, .black.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom)).frame(height: 260)
            }
    }
}
