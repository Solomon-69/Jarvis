// A small panel at the System Settings window while it shows a privacy list: press + there and pick Jarvis. It follows the window and closes when
// the grant arrives or System Settings closes. Window bounds come from CGWindowList, which needs
// no permission.
import AppKit
import SwiftUI

@MainActor
final class DragHelper {
    static let shared = DragHelper()
    private static let size = CGSize(width: 372, height: 64), sidebar: CGFloat = 232
    private var panel: NSPanel?
    private var timer: Timer?
    private var permission: Permission?
    private var missedTicks = 0

    func present(for permission: Permission) {
        self.permission = permission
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
        guard let bounds = Self.settingsWindowBounds() else {
            missedTicks += 1
            if missedTicks > 25 { close() } // ~10 s without a System Settings window
            panel?.orderOut(nil)
            return
        }
        missedTicks = 0
        let screenHeight = NSScreen.screens.first?.frame.height ?? 0
        // Under the window where there is room, so it never covers the list's +; else inside its bottom edge, beside the sidebar.
        let side = bounds.width > Self.size.width + Self.sidebar + 24 ? Self.sidebar : 0, width = min(bounds.width - 24, Self.size.width)
        let bottom = screenHeight - bounds.maxY, below = bottom - Self.size.height - 10
        let y = below > (NSScreen.screens.first?.visibleFrame.minY ?? 0) ? below : bottom + 18
        let frame = NSRect(x: bounds.minX + side + (bounds.width - side - width) / 2, y: y, width: width, height: Self.size.height)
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

    private var hint: LocalizedStringKey {
        switch permission {
        case .files: return "Open Full Disk Access first."
        case .accessibility: return "It is under Recently Requested, or Choose App…"
        default: return "In the upper list. Then Touch ID or your password."
        }
    }

    var body: some View {
        HStack(spacing: 12) {
            BrandBadge(size: 38)
            VStack(alignment: .leading, spacing: 2) {
                Text("Press + in the list and pick Jarvis").font(.system(size: 15, weight: .semibold))
                Text(hint).font(.system(size: 12)).foregroundStyle(.primary.opacity(0.7))
            }
            .lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 0)
        }
        .padding(.leading, 13)
        .padding(.trailing, 32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) { Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).frame(width: 26, height: 26).contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .padding(4)
        }
        .glass(in: RoundedRectangle(cornerRadius: 18))
    }
}
