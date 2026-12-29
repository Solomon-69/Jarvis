// The bar panel's size and place: menus, task rows and scale resize it, and a drag is remembered.
import AppKit

extension HUDController {
    /// The bar, its status row (taller while the Agent menu is open) and one row per other task, times the bar's scale.
    func panelSize(expanded: Bool? = nil, rows: CGFloat? = nil, scale: Double? = nil) -> NSSize {
        let s = CGFloat(scale ?? settings.hudScale)
        let h = Self.size.height + ((expanded ?? model.expanded) ? Self.menuExtra : 0) + (rows ?? TaskBoard.height(for: board.items))
        let w = Self.size.width + ((expanded ?? model.expanded) && model.menuOpen ? 2 * Self.menuSide : 0)
        return NSSize(width: (w * s).rounded(), height: (h * s).rounded())
    }

    /// The top stays put; a new width (a new scale) keeps the bar's horizontal centre.
    func resize(expanded: Bool? = nil, rows: CGFloat? = nil, scale: Double? = nil) {
        let size = panelSize(expanded: expanded, rows: rows, scale: scale)
        contentScale.set(scale ?? settings.hudScale)
        var f = panel.frame
        guard abs(f.height - size.height) > 0.5 || abs(f.width - size.width) > 0.5 else { return }
        f.origin.x = f.midX - size.width / 2
        f.origin.y = f.maxY - size.height
        f.size = size
        // A larger bar at the edge of its screen stays whole; an open menu's extra room is no part of it.
        if scale != nil, !model.expanded, HangPlace.bar.orbX == nil || !settings.blob, let vf = panel.screen?.visibleFrame {
            f = HUDPlacement.rect(BarMove.clamped(NSPoint(x: f.minX, y: f.maxY), size: size, in: vf), size)
        }
        let corner = NSPoint(x: f.minX, y: f.maxY)
        // A bar the user placed stays centred on its place at the new size, on later opens too. The menu's
        // wider panel is not a new place.
        if let was = placedTopLeft, abs(corner.x - was.x) > 0.5 || abs(corner.y - was.y) > 0.5 {
            placedTopLeft = corner // so noteMove does not take this move for a drag
            if scale != nil, HUDPlacement.saved != nil { HUDPlacement.save(topLeft: corner) }
        }
        panel.setFrame(f, display: true, animate: false)
    }

    /// Where the user last dragged the bar, else top centre of the screen under the pointer (HUDPlacement).
    func position() {
        let size = panelSize()
        contentScale.set(settings.hudScale)
        let f = HUDPlacement.frame(for: size)
        placedTopLeft = NSPoint(x: f.minX, y: f.maxY)
        panel.setFrame(f, display: true)
    }

    /// Stores the bar's corner after a user drag. Moves made by position(), resize() (the top stays) and the
    /// Dock flight are skipped.
    func noteMove() {
        guard panel.isVisible, !flight.isFlying else { return }
        let corner = NSPoint(x: panel.frame.minX, y: panel.frame.maxY)
        if let placed = placedTopLeft, abs(placed.x - corner.x) < 0.5, abs(placed.y - corner.y) < 0.5 { return }
        if settings.barLocked { return } // not a drag: macOS moved the panel, such as off a display that went away
        placedTopLeft = corner
        HangPlace.bar.orbX = nil
        if settings.blob, settings.barPlace != "own" { return } // for this once: the next time it opens in its place again
        HUDPlacement.save(topLeft: corner)
    }
}
