// Scripted checks: `--quiet` keeps the app's windows off the screen, out of the Dock and without hotkeys, so a
// check never interrupts whoever uses the Mac. The windows still draw, and `screencapture -l<id>` can read them.
import AppKit

enum QuietHarness {
    static let on = CommandLine.arguments.contains("--quiet")

    @MainActor static func install() {
        guard on else { return }
        NSApp.setActivationPolicy(.accessory)
        // Pictures always in the dark look, whatever the Mac shows now.
        if CommandLine.arguments.contains("--dark") { NSApp.appearance = NSAppearance(named: .darkAqua) }
        if CommandLine.arguments.contains("--light") { NSApp.appearance = NSAppearance(named: .aqua) }
        if CommandLine.arguments.contains("--codex") { BrandTheme.shared.guest = .codex }
        if CommandLine.arguments.contains("--claude") { BrandTheme.shared.guest = .claude } // the app while Claude works the Mac
        pressLater()
        swap(#selector(NSWindow.orderFrontRegardless), #selector(NSWindow.osd_quietOrderFront))
        swap(#selector(NSWindow.makeKeyAndOrderFront(_:)), #selector(NSWindow.osd_quietMakeKey(_:)))
        swap(#selector(NSWindow.makeKey as (NSWindow) -> () -> Void), #selector(NSWindow.osd_quietKey))
    }

    /// `--press x,y,down,up`: a press inside the app's largest window, from its top left, at those seconds. Only the window gets it.
    @MainActor private static func pressLater() {
        let all = CommandLine.arguments
        guard let i = all.firstIndex(of: "--press"), i + 1 < all.count else { return }
        let n = all[i + 1].split(separator: ",").compactMap { Double($0) }
        guard n.count == 4 else { return }
        for (type, at) in [(NSEvent.EventType.leftMouseDown, n[2]), (.leftMouseUp, n[3])] {
            Task { @MainActor in
                try? await Task.sleep(for: .seconds(at))
                guard let w = NSApp.windows.filter(\.isVisible).max(by: { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }) else { return }
                let e = NSEvent.mouseEvent(with: type, location: NSPoint(x: n[0], y: w.frame.height - n[1]), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                           windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseDown ? 1 : 0)
                if let e { w.sendEvent(e) }
            }
        }
    }

    private static func swap(_ a: Selector, _ b: Selector) {
        guard let x = class_getInstanceMethod(NSWindow.self, a), let y = class_getInstanceMethod(NSWindow.self, b) else { return }
        method_exchangeImplementations(x, y)
    }
}

extension NSWindow {
    @objc func osd_quietOrderFront() { osd_park(); osd_quietOrderFront() }
    @objc func osd_quietMakeKey(_ sender: Any?) { osd_park(); orderBack(nil) }
    @objc func osd_quietKey() {}

    /// Below every ordinary window and past the right edge of the screens, but for one point.
    private func osd_park() {
        level = NSWindow.Level(rawValue: -1)
        ignoresMouseEvents = true
        let right = NSScreen.screens.map(\.frame.maxX).max() ?? 0
        // A one-point sliver stays on the screen: macOS cannot capture a glass panel that is wholly outside it.
        if frame.minX < right - 1 { setFrameOrigin(NSPoint(x: right - 1, y: frame.minY)) }
    }
}
