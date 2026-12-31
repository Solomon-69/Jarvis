// Where the board's window and the picture in it go. Only sizes, so that a test can check them on any screen (test/draw-place.test.js).
import CoreGraphics

enum Place {
    /// White round the picture. More at the top of a board in the middle: the orb and its words hang there while it draws.
    static let margin: CGFloat = 26, underOrb: CGFloat = 84

    /// `free`: the screen without the bar at the top and the Dock (visibleFrame). A wished frame is moved and cut until it fits.
    static func window(_ side: String?, free: CGRect, wished: CGRect? = nil) -> CGRect {
        let room = free, half = (free.width / 2).rounded(.down) // no gaps at the edges (Solomon, 31 Dec 2026)
        if let w = wished {
            let size = CGSize(width: min(w.width, room.width), height: min(w.height, room.height))
            return CGRect(x: min(max(w.minX, room.minX), room.maxX - size.width), y: min(max(w.minY, room.minY), room.maxY - size.height), width: size.width, height: size.height)
        }
        switch side {
        case "left": return CGRect(x: room.minX, y: room.minY, width: half, height: room.height)
        case "right": return CGRect(x: room.maxX - half, y: room.minY, width: half, height: room.height)
        default: return room
        }
    }

    /// Excalidraw's row of tools is in view above the board: the orb hangs over that row, so the picture needs no extra room at its top.
    nonisolated(unsafe) static var toolsAbove = false
    static func top(_ side: String?) -> CGFloat { toolsAbove ? margin : side == "left" || side == "right" ? 40 : underOrb }
    /// The largest picture there is room for.
    static func room(_ window: CGSize, _ side: String?) -> CGSize { CGSize(width: window.width - 2 * margin, height: window.height - margin - top(side)) }
    /// The picture's top left corner, from the window's.
    static func corner(_ picture: CGSize, in window: CGSize, _ side: String?) -> CGPoint {
        CGPoint(x: ((window.width - picture.width) / 2).rounded(), y: (top(side) + (room(window, side).height - picture.height) / 2).rounded())
    }
}
