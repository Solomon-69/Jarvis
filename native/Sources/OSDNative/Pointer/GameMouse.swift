import AppKit
import OSDNativeSupport

/// The mouse for a game that has taken it over: only how far it moves counts there, not where it is. Sent to the game's own window, so the real pointer
/// stays where the user left it.
final class GameMouse {
    private let pid: pid_t, window: CGWindowID, at: CGPoint, origin: CGPoint
    private var down: Set<String> = []

    init?(pid: pid_t) {
        guard let w = AppResolver.mainWindow(pid: pid) else { return nil }
        self.pid = pid; window = w.id; origin = w.frame.origin; at = CGPoint(x: w.frame.width / 2, y: w.frame.height / 2)
    }

    /// A press here passes the rules about buttons by, for it names no place. So it is only for a game's picture: never where something to press or to write in lies.
    func mayPress() -> Bool {
        var hit: AXUIElement?
        let p = CGPoint(x: origin.x + at.x, y: origin.y + at.y)
        guard AXUIElementCopyElementAtPosition(AXUIElementCreateApplication(pid), Float(p.x), Float(p.y), &hit) == .success, var e = hit else { return true }
        for _ in 0..<4 {
            var role: CFTypeRef?, up: CFTypeRef?
            AXUIElementCopyAttributeValue(e, kAXRoleAttribute as CFString, &role)
            if Self.pressed.contains(role as? String ?? "") { return false }
            guard AXUIElementCopyAttributeValue(e, kAXParentAttribute as CFString, &up) == .success, let next = up, CFGetTypeID(next) == AXUIElementGetTypeID() else { return true }
            e = next as! AXUIElement
        }
        return true
    }
    private static let pressed: Set<String> = ["AXButton", "AXLink", "AXMenuItem", "AXTextField", "AXTextArea", "AXCheckBox", "AXRadioButton", "AXPopUpButton", "AXComboBox"]

    func play(_ beat: KeyTimeline.MouseBeat) {
        switch beat {
        case .turn(_, let dx, let dy):
            send(down.contains("left") ? .leftMouseDragged : down.contains("right") ? .rightMouseDragged : .mouseMoved, CGPoint(x: dx, y: dy))
        case .button(_, let name, let isDown):
            guard down.contains(name) != isDown else { return }
            if isDown { down.insert(name) } else { down.remove(name) }
            send(name == "right" ? (isDown ? .rightMouseDown : .rightMouseUp) : (isDown ? .leftMouseDown : .leftMouseUp), nil, pressed: isDown)
        }
    }

    /// On every way out: no button stays down by itself.
    func letGo() { for name in down { play(.button(at: 0, name: name, down: false)) } }

    private func send(_ type: NSEvent.EventType, _ delta: CGPoint?, pressed: Bool = false) {
        WindowEventPoster.makeEvent(type: type, windowID: window, localTopLeft: at, pid: pid, eventNumber: 1, clickCount: delta == nil ? 1 : 0, pressure: pressed ? 1 : 0, delta: delta)?.postToPid(pid)
    }
}
