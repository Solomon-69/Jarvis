import OSDNativeSupport
import AppKit
import ApplicationServices
import Foundation

/// Windows, the Mac's own shortcuts and the bin, done with the rights Jarvis has already (Accessibility and its files): no app is
/// controlled by script for these, so macOS has nothing to ask the person.
enum Desk {
    /// Puts the main window of an app on a part of its screen, in front of that app's other windows. Returns where it ended up.
    /// `window`: the number of one window of the app; without it the one in front is meant. "front" only brings it there.
    static func place(pid: pid_t, where part: String, window id: Int? = nil, at point: CGPoint? = nil) throws -> [String: Any] {
        let named = try id.map { try one($0, pid: pid) }
        guard let win = named ?? AXHelpers.mainWindowElement(pid: pid), let now = AXHelpers.frame(win) else { throw NativeError.notFound("no window to place") }
        let area = visibleArea(near: now), half = (area.width / 2).rounded(.down)
        var want = area
        switch part {
        case "left": want.size.width = half
        case "right": want.origin.x += half; want.size.width -= half
        case "top", "bottom", "topleft", "topright", "bottomleft", "bottomright":
            let high = (area.height / 2).rounded(.down)
            if part.hasPrefix("bottom") { want.origin.y += high; want.size.height -= high } else { want.size.height = high }
            if part.hasSuffix("left") { want.size.width = half } else if part.hasSuffix("right") { want.origin.x += half; want.size.width -= half }
        case "other":
            guard let there = otherArea(than: now) else { throw NativeError.notFound("there is only one screen") }
            let size = CGSize(width: min(now.width, there.width), height: min(now.height, there.height))
            want = CGRect(x: (there.midX - size.width / 2).rounded(), y: (there.midY - size.height / 2).rounded(), width: size.width, height: size.height)
        case "fill": break
        case "front" where id != nil: want = now
        case "at" where point != nil: want = CGRect(origin: point!, size: now.size) // back to where it stood
        case "centre":
            want = CGRect(x: (area.midX - now.width / 2).rounded(), y: max(area.minY, (area.midY - now.height / 2).rounded()), width: now.width, height: now.height)
        default: throw NativeError.invalidArgs("place is left, right, top, bottom, a corner, other, fill or centre")
        }
        if AXHelpers.bool(win, "AXFullScreen") == true { throw NativeError.failed("the window is full screen") }
        if part == "centre" || part == "at" { set(win, want.origin) } else if part != "front" {
            // Size, place, and the size again where a window near an edge refused one that would have reached past the screen.
            still(pid) {
                set(win, want.size); set(win, want.origin)
                if let got = AXHelpers.frame(win), abs(got.width - want.width) > 2 || abs(got.height - want.height) > 2 { set(win, want.size) }
            }
        }
        _ = AXUIElementPerformAction(win, kAXRaiseAction as CFString)
        if id != nil { AXUIElementSetAttributeValue(win, kAXMainAttribute as CFString, kCFBooleanTrue) }
        if part == "front" { return ["window": id ?? 0] }
        guard let got = AXHelpers.frame(win) else { throw NativeError.failed("the window is gone") }
        DockRoom.placed(win, pid: pid, frame: got, area: area)
        DockRoom.lift(pid: pid, area: area, but: part == "centre" ? nil : win)
        guard abs(got.minX - want.minX) <= 30, abs(got.minY - want.minY) <= 30 else { throw NativeError.failed("the window did not move") }
        return ["x": Double(got.minX), "y": Double(got.minY), "width": Double(got.width), "height": Double(got.height), "window": id ?? 0]
    }

    /// The free area of another screen than the one the window is on, in the same coordinates; nil with one screen.
    private static func otherArea(than now: CGRect) -> CGRect? {
        let high = NSScreen.screens.first?.frame.height ?? 0
        let all = NSScreen.screens.map { CGRect(x: $0.visibleFrame.minX, y: high - $0.visibleFrame.maxY, width: $0.visibleFrame.width, height: $0.visibleFrame.height) }
        return all.first { !$0.contains(CGPoint(x: now.midX, y: now.midY)) }
    }

    /// Brings a minimised window back from the Dock: of this app, or of any when it has none.
    static func restore(pid: pid_t?) throws -> [String: Any] {
        let apps = NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular }.sorted { a, _ in a.processIdentifier == pid }
        for app in apps {
            let all = AXHelpers.attr(AXUIElementCreateApplication(app.processIdentifier), kAXWindowsAttribute) as? [AXUIElement] ?? []
            guard let win = all.first(where: { AXHelpers.bool($0, kAXMinimizedAttribute) == true }) else { continue }
            guard AXUIElementSetAttributeValue(win, kAXMinimizedAttribute as CFString, kCFBooleanFalse) == .success else { throw NativeError.failed("the window stays in the Dock") }
            _ = AXUIElementPerformAction(win, kAXRaiseAction as CFString)
            app.activate()
            return ["app": app.localizedName ?? "", "title": AXHelpers.str(win, kAXTitleAttribute)]
        }
        throw NativeError.notFound("no window is minimised")
    }

    /// One window of an app by its number, also when another one is in front.
    private static func one(_ id: Int, pid: pid_t) throws -> AXUIElement {
        let all = AXHelpers.attr(AXUIElementCreateApplication(pid), kAXWindowsAttribute) as? [AXUIElement] ?? []
        guard let win = all.first(where: { AXHelpers.windowID(of: $0).map(Int.init) == id }) else { throw NativeError.notFound("that window is gone") }
        return win
    }

    /// Brings the window at the back of an app to its front: called again and again, it goes through all of them.
    static func nextWindow(pid: pid_t) throws -> [String: Any] {
        let all = (AXHelpers.attr(AXUIElementCreateApplication(pid), kAXWindowsAttribute) as? [AXUIElement] ?? [])
            .filter { AXHelpers.str($0, kAXSubroleAttribute) == kAXStandardWindowSubrole as String && AXHelpers.bool($0, kAXMinimizedAttribute) != true }
        guard all.count > 1, let last = all.last else { throw NativeError.notFound("only one window here") }
        guard AXUIElementPerformAction(last, kAXRaiseAction as CFString) == .success else { throw NativeError.failed("the window did not come to the front") }
        AXUIElementSetAttributeValue(last, kAXMainAttribute as CFString, kCFBooleanTrue)
        return ["title": AXHelpers.str(last, kAXTitleAttribute)]
    }

    /// A shortcut macOS itself listens for (the next desktop, lock, the emoji picker).
    static func systemKey(code: Int, mods: [String]) throws {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        let known: [String: (CGKeyCode, CGEventFlags)] = ["ctrl": (59, .maskControl), "cmd": (55, .maskCommand), "shift": (56, .maskShift), "alt": (58, .maskAlternate), "fn": (63, .maskSecondaryFn)]
        let held = try mods.map { m in guard let k = known[m] else { throw NativeError.invalidArgs("unknown modifier \(m)") }; return k }
        if KeyLayout.shared.quits(CGKeyCode(code), command: mods.contains("cmd"), meant: nil) { throw NativeError.invalidArgs("this key would quit the app on the keyboard chosen here; nothing was pressed") }
        let source = CGEventSource(stateID: .hidSystemState)
        func post(_ key: CGKeyCode, _ down: Bool, _ flags: CGEventFlags) {
            guard let e = CGEvent(keyboardEventSource: source, virtualKey: key, keyDown: down) else { return }
            e.flags = flags
            e.post(tap: .cghidEventTap)
            usleep(8_000)
        }
        // The modifiers go down and up as keys of their own, as on a keyboard: macOS's own shortcuts look for that.
        var flags: CGEventFlags = []
        for (key, flag) in held { flags.insert(flag); post(key, true, flags) }
        let arrow: CGEventFlags = (123...126).contains(code) ? [.maskSecondaryFn, .maskNumericPad] : [] // an arrow key says so of itself
        post(CGKeyCode(code), true, flags.union(arrow))
        post(CGKeyCode(code), false, flags.union(arrow))
        for (key, flag) in held.reversed() { flags.remove(flag); post(key, false, flags) }
    }

    private typealias GetBright = @convention(c) (CGDirectDisplayID, UnsafeMutablePointer<Float>) -> Int32
    private typealias SetBright = @convention(c) (CGDirectDisplayID, Float) -> Int32
    private static let displays = dlopen("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", RTLD_NOW)

    /// Makes the main screen brighter or darker by a part of the whole, and tells how bright it is now (0 to 1).
    static func brightness(by step: Double) throws -> [String: Any] {
        guard let lib = displays, let g = dlsym(lib, "DisplayServicesGetBrightness"), let s = dlsym(lib, "DisplayServicesSetBrightness") else { throw NativeError.failed("this Mac does not tell its brightness") }
        let get = unsafeBitCast(g, to: GetBright.self), set = unsafeBitCast(s, to: SetBright.self), id = CGMainDisplayID()
        var was: Float = 0, now: Float = 0
        guard get(id, &was) == 0 else { throw NativeError.failed("this screen has no brightness to change") }
        guard set(id, min(1, max(0.05, was + Float(step)))) == 0, get(id, &now) == 0 else { throw NativeError.failed("the brightness did not change") }
        return ["was": Double(was), "now": Double(now)]
    }

    /// The music keys, as the keyboard sends them.
    static func mediaKey(_ name: String) throws {
        guard AXIsProcessTrusted() else { throw NativeError.permission("accessibility") }
        guard let code = ["play": 16, "next": 17, "previous": 18][name] else { throw NativeError.invalidArgs("no such key: \(name)") }
        for down in [true, false] {
            let state = down ? 0xA : 0xB
            let e = NSEvent.otherEvent(with: .systemDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: UInt(state << 8)), timestamp: 0,
                                       windowNumber: 0, context: nil, subtype: 8, data1: (code << 16) | (state << 8), data2: -1)
            e?.cgEvent?.post(tap: .cghidEventTap)
            usleep(12_000)
        }
    }

    /// Presses an app's own icon in the menu bar, as a click does: many small apps have nothing else. Returns the icon's words.
    static func menuIcon(pid: pid_t, press: Bool) throws -> [String: Any] {
        guard NSRunningApplication(processIdentifier: pid)?.isFinishedLaunching == true else { throw NativeError.failed("this app is still opening") }
        guard let b = AXHelpers.attr(AXUIElementCreateApplication(pid), "AXExtrasMenuBar"), CFGetTypeID(b) == AXUIElementGetTypeID(),
              let icon = AXHelpers.children(b as! AXUIElement).first else { throw NativeError.notFound("this app has no icon in the menu bar") }
        let words = [kAXTitleAttribute, kAXDescriptionAttribute, kAXHelpAttribute].map { AXHelpers.str(icon, $0) }.filter { !$0.isEmpty }.joined(separator: ", ")
        guard press else { return ["icon": words] }
        let r = AXUIElementPerformAction(icon, kAXPressAction as CFString)
        // An icon that opens a menu answers only when the menu closes: no answer in time is an open menu.
        guard r == .success || r == .cannotComplete else { throw NativeError.failed("the menu bar icon did not take the press") }
        return ["icon": words]
    }

    /// Moves a file to the bin, never past it. Returns where it is there, so that it can come back.
    static func trash(path: String) throws -> [String: Any] {
        var out: NSURL?
        try FileManager.default.trashItem(at: URL(fileURLWithPath: path), resultingItemURL: &out)
        return ["path": out?.path ?? ""]
    }

    /// The part of the screen a window is on that the menu bar and the Dock leave free, counted from the top as windows are.
    static func visibleArea(near frame: CGRect) -> CGRect {
        let top = NSScreen.screens.first?.frame.height ?? 0
        let flipped = { (r: CGRect) in CGRect(x: r.minX, y: top - r.maxY, width: r.width, height: r.height) }
        let mine = NSScreen.screens.max { a, b in area(flipped(a.frame).intersection(frame)) < area(flipped(b.frame).intersection(frame)) }
        return flipped((mine ?? NSScreen.main ?? NSScreen.screens[0]).visibleFrame)
    }
    private static func area(_ r: CGRect) -> CGFloat { r.isNull ? 0 : r.width * r.height }

    /// Moves windows of an app without its animation. An app that was told somebody reads its screen (Claude, Chrome: AXHelpers) glides every
    /// change of size and place, and a second change in the middle of the first made it shake.
    @discardableResult static func still<T>(_ pid: pid_t, _ move: () -> T) -> T {
        let app = AXUIElementCreateApplication(pid), key = "AXEnhancedUserInterface"
        guard AXHelpers.bool(app, key) == true else { return move() }
        AXUIElementSetAttributeValue(app, key as CFString, kCFBooleanFalse)
        defer { AXUIElementSetAttributeValue(app, key as CFString, kCFBooleanTrue) }
        return move()
    }

    static func set(_ win: AXUIElement, _ p: CGPoint) {
        var p = p
        if let v = AXValueCreate(.cgPoint, &p) { _ = AXUIElementSetAttributeValue(win, kAXPositionAttribute as CFString, v) }
    }
    static func set(_ win: AXUIElement, _ s: CGSize) {
        var s = s
        if let v = AXValueCreate(.cgSize, &s) { _ = AXUIElementSetAttributeValue(win, kAXSizeAttribute as CFString, v) }
    }
}
