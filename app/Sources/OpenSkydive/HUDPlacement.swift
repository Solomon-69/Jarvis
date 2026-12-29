// Where the command bar opens. By default at the top centre of the screen under the pointer; once the
// user drags the bar, its top-left corner is stored and every later open uses it, kept on screen.
// With the orb on it opens where Settings say, at the top or in the middle, and a drag counts for that once.
// "Reset to center" in Settings, or asking for it in the bar, goes back to the default placement (HUDController.place).
import AppKit

@MainActor
enum HUDPlacement {
    private static var key: String { AppSettings.shared.blob ? "centreBarTopLeft" : "hudTopLeft" }

    /// The stored top-left corner (AppKit global coordinates), if the user has moved the bar.
    static var saved: NSPoint? {
        if AppSettings.shared.blob, AppSettings.shared.barPlace != "own" { return nil }
        // Numbers when the app stored them; strings when set by hand with `defaults write ... -array x y`.
        let v = (UserDefaults.standard.array(forKey: key) ?? []).compactMap { ($0 as? NSNumber)?.doubleValue ?? Double($0 as? String ?? "") }
        guard v.count == 2 else { return nil }
        return NSPoint(x: v[0], y: v[1])
    }

    static func save(topLeft p: NSPoint) {
        UserDefaults.standard.set([Double(p.x), Double(p.y)], forKey: key)
    }

    static func forget() { UserDefaults.standard.removeObject(forKey: key) }

    /// The point right under the orb (HUDController sets it).
    static var underOrb: (() -> NSPoint)?

    /// Moves the bar (HUDController.place): the Settings button and jarvis://set go through it.
    static var move: (BarMove) -> Void = { _ in }

    /// The frame for a bar of `size`: the stored corner when the bar there still overlaps a screen (clamped
    /// so the whole bar is visible), else the top centre of the screen under the pointer, below the menu bar.
    static func frame(for size: NSSize) -> NSRect {
        if let p = saved, let screen = screen(overlapping: NSRect(x: p.x, y: p.y - size.height, width: size.width, height: size.height)) {
            HangPlace.bar.orbX = nil
            return rect(BarMove.clamped(p, size: size, in: screen.visibleFrame), size)
        }
        let mouse = NSEvent.mouseLocation
        let screen = NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main ?? NSScreen.screens[0]
        // With the orb on, the bar hangs right under it, as Skydive's typing field does.
        if AppSettings.shared.blob, AppSettings.shared.barPlace == "middle" {
            HangPlace.bar.orbX = nil
            let area = Blob.screen.visibleFrame
            return rect(NSPoint(x: (area.midX - size.width / 2).rounded(), y: (area.midY + size.height / 2).rounded()), size)
        }
        if AppSettings.shared.blob {
            let under = underOrb?() ?? NSPoint(x: screen.visibleFrame.midX, y: screen.visibleFrame.maxY - 40)
            return HangPlace.bar.frame(size, orb: under, top: under, scale: CGFloat(AppSettings.shared.hudScale), screen: Blob.screen.frame)
        }
        return rect(BarMove.to("default").corner(from: .zero, size: size, in: screen.visibleFrame), size)
    }

    static func rect(_ corner: NSPoint, _ size: NSSize) -> NSRect {
        NSRect(x: corner.x, y: corner.y - size.height, width: size.width, height: size.height)
    }

    /// The screen that shows most of `r`; a bar left on a disconnected display finds none.
    static func screen(overlapping r: NSRect) -> NSScreen? {
        func area(_ s: NSScreen) -> CGFloat { let i = s.frame.intersection(r); return i.isNull ? 0 : i.width * i.height }
        return NSScreen.screens.filter { area($0) > 0 }.max { area($0) < area($1) }
    }
}
