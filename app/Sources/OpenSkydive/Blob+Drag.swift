// The orb can be dragged by its mark. A press that moves is a drag and never the click that talks to it.
import AppKit

@MainActor
final class BlobDrag {
    private var from: (mouse: NSPoint, centre: NSPoint)?
    private(set) var isDragging = false
    private var monitor: Any?
    private static let nudge: CGFloat = 6

    /// `centre` in screen coordinates; `move` while the hand moves, `drop` when it lets go.
    init(_ panel: NSPanel, radius: @escaping () -> CGFloat, centre: @escaping () -> NSPoint, move: @escaping (NSPoint) -> Void, drop: @escaping () -> Void) {
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .leftMouseDragged, .leftMouseUp]) { [weak self, weak panel] event in
            guard let self, let panel, event.window === panel else { return event }
            let mouse = panel.convertPoint(toScreen: event.locationInWindow), c = centre()
            switch event.type {
            case .leftMouseDown:
                self.from = hypot(mouse.x - c.x, mouse.y - c.y) <= radius() ? (mouse, c) : nil
            case .leftMouseDragged:
                guard let from = self.from else { return event }
                let dx = mouse.x - from.mouse.x, dy = mouse.y - from.mouse.y
                guard self.isDragging || hypot(dx, dy) > Self.nudge else { return nil }
                self.isDragging = true
                move(NSPoint(x: from.centre.x + dx, y: from.centre.y + dy))
                return nil
            default:
                self.from = nil
                guard self.isDragging else { return event }
                self.isDragging = false
                drop()
                // The button under the hand lets go somewhere else, so it is not pressed.
                return NSEvent.mouseEvent(with: .leftMouseUp, location: NSPoint(x: -9999, y: -9999), modifierFlags: [], timestamp: event.timestamp, windowNumber: event.windowNumber,
                                          context: nil, eventNumber: event.eventNumber, clickCount: 1, pressure: 0)
            }
            return event
        }
    }
}
