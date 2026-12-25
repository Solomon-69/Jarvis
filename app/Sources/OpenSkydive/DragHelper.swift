// A small panel that docks on the bottom edge of the System Settings window while it shows a
// privacy list, with the app tile to drag into that list. It follows the window and closes when
// the grant arrives or System Settings closes. Window bounds come from CGWindowList, which needs
// no permission.
import AppKit
import SwiftUI

@MainActor
final class DragHelper {
    static let shared = DragHelper()
    private var panel: NSPanel?
    private var timer: Timer?
    private var permission: Permission?
    private var missedTicks = 0

    func present(for permission: Permission) {
        self.permission = permission
        AppDrag.shared.phase = .waiting
        missedTicks = 0
        if panel == nil { panel = makePanel() }
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.track() }
        }
    }

    /// The panel by itself, for a picture (--quiet --show draghelper).
    func preview() {
        let p = makePanel()
        p.setFrame(NSRect(x: 200, y: 200, width: 520, height: 104), display: true)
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
        let width = min(bounds.width - 24, 520)
        let frame = NSRect(x: bounds.midX - width / 2, y: screenHeight - bounds.maxY + 14, width: width, height: 104)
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
        let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 480, height: 104),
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

    var body: some View {
        HStack(spacing: 16) {
            AppTile(large: true)
                .offset(y: lifted && drag.phase == .waiting ? -5 : 0)
                .opacity(drag.phase == .dragging ? 0.35 : 1)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(dropped ? "Now switch Jarvis on" : "Drag this tile up into the list").font(.system(size: 15, weight: .semibold))
                    Image(systemName: dropped ? "checkmark" : "arrow.up").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.accentColor)
                        .offset(y: lifted && !dropped ? -3 : 0)
                }
                Text(dropped ? "It is in the list above." : "Hold it, move it over the list, let go. Then switch it on.")
                    .font(.system(size: 12)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(.leading, 16)
        .padding(.trailing, 40)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) { Image(systemName: "xmark").font(.system(size: 11, weight: .bold)).frame(width: 28, height: 28).contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .padding(8)
        }
        .glass(in: RoundedRectangle(cornerRadius: 18))
        .onAppear { if !still { withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) { lifted = true } } }
    }
}
