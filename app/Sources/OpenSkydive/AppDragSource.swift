// The app as something to drag into a System Settings list, the way Finder drags it: the file itself is on the drag pasteboard from the
// start and the list may copy, link or take it as it likes. SwiftUI's onDrag only promises the file, and only as a copy.
import AppKit
import SwiftUI

/// What the drag is doing, for the panel under System Settings.
@MainActor
final class AppDrag: ObservableObject {
    enum Phase { case waiting, dragging, dropped }
    static let shared = AppDrag()
    @Published var phase = Phase.waiting
}

struct AppDragSource: NSViewRepresentable {
    func makeNSView(context: Context) -> AppDragView { AppDragView() }
    func updateNSView(_ view: AppDragView, context: Context) {}
}

final class AppDragView: NSView, NSDraggingSource {
    private static let slack: CGFloat = 3, iconSide: CGFloat = 56
    private var pressed: NSPoint?

    /// The panel and the first-run window are often not the active window: the first press must already count.
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .openHand) }

    override func mouseDown(with event: NSEvent) { pressed = convert(event.locationInWindow, from: nil) }
    override func mouseUp(with event: NSEvent) { pressed = nil }

    override func mouseDragged(with event: NSEvent) {
        let at = convert(event.locationInWindow, from: nil)
        guard let from = pressed, hypot(at.x - from.x, at.y - from.y) > Self.slack else { return }
        pressed = nil
        let url = Bundle.main.bundleURL, item = NSDraggingItem(pasteboardWriter: url as NSURL), side = Self.iconSide
        item.setDraggingFrame(NSRect(x: at.x - side / 2, y: at.y - side / 2, width: side, height: side), contents: NSWorkspace.shared.icon(forFile: url.path))
        AppDrag.shared.phase = .dragging
        beginDraggingSession(with: [item], event: event, source: self).animatesToStartingPositionsOnCancelOrFail = true
    }

    func draggingSession(_ session: NSDraggingSession, sourceOperationMaskFor context: NSDraggingContext) -> NSDragOperation {
        context == .outsideApplication ? [.copy, .link, .generic] : []
    }

    func draggingSession(_ session: NSDraggingSession, endedAt point: NSPoint, operation: NSDragOperation) {
        AppDrag.shared.phase = operation.isEmpty ? .waiting : .dropped
    }
}
