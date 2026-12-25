// A small panel that docks on the bottom edge of the System Settings window while it shows a
// privacy list, with the app tile to drag into that list. It follows the window and closes when
// the grant arrives or System Settings closes. Window bounds come from CGWindowList, which needs
// no permission.
import AppKit
import SwiftUI

@MainActor
final class DragHelper {
    static let shared = DragHelper()
    private static let size = CGSize(width: 452, height: 80), sidebar: CGFloat = 232
    private var panel: NSPanel?
    private var timer: Timer?
    private var permission: Permission?
    private var missedTicks = 0

    func present(for permission: Permission) {
        self.permission = permission
        AppDrag.shared.phase = .waiting
        missedTicks = 0
        panel?.orderOut(nil)
        panel = makePanel() // its words are this permission's
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.track() }
        }
    }

    /// The panel by itself, for a picture (--quiet --show draghelper).
    func preview() {
        let p = makePanel()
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
        guard let permission, !permission.granted else { close(); return }
        guard AppDrag.shared.phase != .dragging else { return }
        guard let bounds = Self.settingsWindowBounds() else {
            missedTicks += 1
            if missedTicks > 25 { close() } // ~10 s without a System Settings window
            panel?.orderOut(nil)
            return
        }
        missedTicks = 0
        let screenHeight = NSScreen.screens.first?.frame.height ?? 0
        // Under the list itself, beside the sidebar.
        let side = bounds.width > Self.size.width + Self.sidebar + 24 ? Self.sidebar : 0, width = min(bounds.width - 24, Self.size.width)
        let frame = NSRect(x: bounds.minX + side + (bounds.width - side - width) / 2, y: screenHeight - bounds.maxY + 18, width: width, height: Self.size.height)
        panel?.setFrame(frame, display: true)
        panel?.orderFrontRegardless()
    }

    /// Bounds (top-left origin) of the frontmost on-screen System Settings window.
    static func settingsWindowBounds() -> CGRect? {
        let settingsPID = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.systempreferences").first?.processIdentifier
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        for w in list {
            let pidMatch = settingsPID != nil && (w[kCGWindowOwnerPID as String] as? pid_t) == settingsPID
            let nameMatch = (w[kCGWindowOwnerName as String] as? String) == "System Settings"
            guard pidMatch || nameMatch,
                  (w[kCGWindowLayer as String] as? Int) == 0,
                  let b = w[kCGWindowBounds as String] as? [String: CGFloat],
                  let width = b["Width"], width > 300 else { continue }
            return CGRect(x: b["X"] ?? 0, y: b["Y"] ?? 0, width: width, height: b["Height"] ?? 0)
        }
        return nil
    }

    private func makePanel() -> NSPanel {
        let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: Self.size.width, height: Self.size.height),
                        styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = .floating
        p.backgroundColor = .clear
        p.isOpaque = false
        p.hasShadow = true
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        let view = NSHostingView(rootView: LocalizedRoot { DragHelperView(permission: permission ?? .accessibility,
                                                               onClose: { [weak self] in self?.close() }) })
        view.sizingOptions = [] // the panel's frame decides, never the content
        p.contentView = view
        return p
    }
}

struct DragHelperView: View {
    let permission: Permission
    var onClose: () -> Void
    @ObservedObject private var drag = AppDrag.shared
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var lifted = false

    private var dropped: Bool { drag.phase == .dropped }
    private var title: LocalizedStringKey {
        if !Permission.listTakesDrops { return "Switch Jarvis on in the list" }
        return dropped ? "Now switch Jarvis on" : "Drag this tile up into the list"
    }
    private var hint: LocalizedStringKey {
        if !Permission.listTakesDrops {
            return permission == .files ? "Open Full Disk Access, press + and pick Jarvis." : "Not there? Press + and pick Jarvis."
        }
        return dropped ? "It is in the list above." : "Drop it there, then switch it on."
    }

    var body: some View {
        HStack(spacing: 16) {
            AppTile()
                .offset(y: lifted && drag.phase == .waiting && Permission.listTakesDrops ? -5 : 0)
                .opacity(drag.phase == .dragging ? 0.35 : 1)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(title).font(.system(size: 15, weight: .semibold))
                    Image(systemName: dropped ? "checkmark" : "arrow.up").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.accentColor)
                        .offset(y: lifted && !dropped ? -3 : 0)
                }
                Text(hint)
                    .font(.system(size: 12)).foregroundStyle(.primary.opacity(0.7)).lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(.leading, 13)
        .padding(.trailing, 40)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) { Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).frame(width: 26, height: 26).contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .padding(4)
        }
        .glass(in: RoundedRectangle(cornerRadius: 18))
        .onAppear { if !still { withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) { lifted = true } } }
    }
}
