// Jarvis's own windows (Settings, What's New, Welcome) lie wholly below the bar at the top and above the Dock, on every screen.
// Only sizes, so that a test can check them on any screen (test/window-room.test.js).
import CoreGraphics

enum WindowRoom {
    static let gap: CGFloat = 8

    /// How much smaller a window of this size must be drawn to fit; 1 when there is room. `free`: the screen's visibleFrame.
    static func scale(_ size: CGSize, free: CGRect) -> CGFloat {
        min(1, (free.width - 2 * gap) / size.width, (free.height - 2 * gap) / size.height)
    }

    /// In the middle, a little above it as macOS does, and never past an edge.
    static func frame(_ size: CGSize, free: CGRect) -> CGRect {
        let k = scale(size, free: free), w = (size.width * k).rounded(.down), h = (size.height * k).rounded(.down)
        let y = free.minY + (free.height - h) * 0.6
        return CGRect(x: (free.midX - w / 2).rounded(), y: min(max(y.rounded(), free.minY + gap), free.maxY - gap - h), width: w, height: h)
    }
}
