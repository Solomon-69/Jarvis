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
        swap(#selector(NSWindow.orderFrontRegardless), #selector(NSWindow.osd_quietOrderFront))
        swap(#selector(NSWindow.makeKeyAndOrderFront(_:)), #selector(NSWindow.osd_quietMakeKey(_:)))
        swap(#selector(NSWindow.makeKey as (NSWindow) -> () -> Void), #selector(NSWindow.osd_quietKey))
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
