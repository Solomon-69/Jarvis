// A small panel at the System Settings window while it shows a privacy list. It says what to do at each step, from + to Touch ID
// (PermissionStep), follows the window, and closes when the grant arrives or System Settings closes. Window bounds come from
// CGWindowList, which needs no permission.
import AppKit
import SwiftUI

@MainActor
final class DragHelper {
    static let shared = DragHelper()
    private static let size = CGSize(width: 416, height: 64), sidebar: CGFloat = 232, tick = 0.25
    private var panel: NSPanel?
    private var timer: Timer?
    private var permission: Permission?
    private let state = DragHelperState()
    private var missedTicks = 0, doneTicks = 0

    func present(for permission: Permission) {
        self.permission = permission
        missedTicks = 0
        doneTicks = 0
        state.step = .add
        panel?.orderOut(nil)
        panel = makePanel(permission)
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: Self.tick, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.track() }
        }
    }

    /// The panel by itself, for a picture (--quiet --show draghelper [--permission screen] [--step pick]).
    func preview() {
        func argument(_ name: String) -> String? {
            let all = CommandLine.arguments
            return all.firstIndex(of: name).flatMap { $0 + 1 < all.count ? all[$0 + 1] : nil }
        }
        state.step = argument("--step").flatMap(PermissionStep.init) ?? .add
        let p = makePanel(argument("--permission").flatMap(Permission.init) ?? .accessibility)
        p.setFrame(NSRect(x: 200, y: 200, width: Self.size.width, height: Self.size.height), display: true)
        p.orderFrontRegardless()
        panel = p
    }

    func close() {
        timer?.invalidate()
        timer = nil
        panel?.orderOut(nil)
    }

    private func track() {
        guard let permission else { close(); return }
        let windows = Self.settingsWindows()
        if permission.granted {
            // Said for a moment, then out of the way.
            state.step = .done
            doneTicks += 1
            if doneTicks > Int(2.5 / Self.tick) || windows.isEmpty { close() }
            return
        }
        guard let front = windows.first(where: { $0.frame.width > 300 })?.frame else {
            missedTicks += 1
            if missedTicks > Int(10 / Self.tick) { close() }
            panel?.orderOut(nil)
            return
        }
        missedTicks = 0
        state.step = .now(permission.list, windows: windows.map(\.frame.size), title: windows.last?.title)
        place(at: front)
    }

    /// Under the front window where there is room, so it covers none of its buttons; else beside it; else inside its bottom edge.
    private func place(at bounds: CGRect) {
        guard let screen = NSScreen.screens.first else { return }
        let free = screen.visibleFrame, size = Self.size, gap: CGFloat = 10
        let side = bounds.width > size.width + Self.sidebar + 24 ? Self.sidebar : 0
        let bottom = screen.frame.height - bounds.maxY
        var origin = NSPoint(x: bounds.minX + side + (bounds.width - side - size.width) / 2, y: bottom - size.height - gap)
        if origin.y < free.minY {
            if bounds.maxX + gap + size.width <= free.maxX { origin = NSPoint(x: bounds.maxX + gap, y: bottom + bounds.height / 2) }
            else { origin.y = bottom + 18 }
        }
        origin.x = min(max(origin.x, free.minX + gap), free.maxX - size.width - gap)
        panel?.setFrame(NSRect(origin: origin, size: size), display: true)
        panel?.orderFrontRegardless()
    }

    /// System Settings' windows on screen, front first (top-left origin): the settings window and any dialog over it.
    static func settingsWindows() -> [(frame: CGRect, title: String?)] {
        let settingsPID = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.systempreferences").first?.processIdentifier
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return list.compactMap { w in
            guard let pid = settingsPID, (w[kCGWindowOwnerPID as String] as? pid_t) == pid, [0, 8].contains(w[kCGWindowLayer as String] as? Int ?? -1), // 8: a dialog
                  let b = w[kCGWindowBounds as String] as? [String: CGFloat], let width = b["Width"], let height = b["Height"],
                  width > 200, height > 120 else { return nil }
            return (CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: width, height: height), w[kCGWindowName as String] as? String)
        }
    }

    private func makePanel(_ permission: Permission) -> NSPanel {
        let p = NSPanel(contentRect: NSRect(origin: .zero, size: Self.size),
                        styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = .floating
        p.backgroundColor = .clear
        p.isOpaque = false
        p.hasShadow = true
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        let state = state
        let view = NSHostingView(rootView: LocalizedRoot { DragHelperView(permission: permission, state: state,
                                                               onClose: { [weak self] in self?.close() }) })
        view.sizingOptions = [] // the panel's frame decides, never the content
        p.contentView = view
        return p
    }
}

@MainActor
final class DragHelperState: ObservableObject {
    @Published var step = PermissionStep.add
}

private extension Permission {
    var list: PermissionStep.List { self == .screen ? .screen : self == .files ? .files : .accessibility }
}

struct DragHelperView: View {
    let permission: Permission
    @ObservedObject var state: DragHelperState
    var onClose: () -> Void
    @Environment(\.accessibilityReduceMotion) private var still

    private var words: (LocalizedStringKey, LocalizedStringKey) {
        switch state.step {
        case .open: return ("Open Full Disk Access", "In the list on this page.")
        case .add:
            let hint: LocalizedStringKey = permission == .screen ? "The upper list, not the lower one."
                : "At the bottom left of the list."
            return ("Press + under the list", hint)
        case .pick: return ("Pick Jarvis", "In Applications. Then press Open.")
        case .scope:
            return permission == .files ? ("Press Bypass System Protections", "Choose Folders allows only some.")
                : ("Press Override System Protections", "Choose Apps allows only some.")
        case .review:
            return (permission == .files ? "Press OK on each line, then Turn On" : "Press OK on each line, then Allow", "This warning is normal. Scroll down for the rest.")
        case .confirm: return ("Use Touch ID or your password", "Your Mac checks that it is you.")
        case .done: return ("Jarvis is allowed", "You can go back to Jarvis now.")
        }
    }

    var body: some View {
        let steps = PermissionStep.all(permission.list), at = steps.firstIndex(of: state.step) ?? steps.count
        HStack(spacing: 12) {
            BrandBadge(size: 38)
            VStack(alignment: .leading, spacing: 2) {
                Text(words.0).font(.system(size: 15, weight: .semibold))
                Text(words.1).font(.system(size: 12)).foregroundStyle(.primary.opacity(0.7))
            }
            .lineLimit(1).minimumScaleFactor(0.8)
            .id(state.step)
            .transition(still ? .opacity : .asymmetric(insertion: .push(from: .bottom), removal: .opacity))
            Spacer(minLength: 4)
            HStack(spacing: 4) {
                ForEach(steps.indices, id: \.self) { n in
                    Capsule().fill(n <= at ? Color.accentColor : Color.primary.opacity(0.2)).frame(width: n == at ? 14 : 6, height: 5)
                }
            }
        }
        .padding(.leading, 13)
        .padding(.trailing, 34)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .clipped()
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) { Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).frame(width: 26, height: 26).contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .padding(4)
        }
        .glass(in: RoundedRectangle(cornerRadius: 18))
        .animation(.easeOut(duration: 0.25), value: state.step)
    }
}
