// The first picture of the screen that the app takes: only then does macOS put its last question about Screen Recording (Permissions).
import CoreGraphics
import ScreenCaptureKit

enum OrbSight {
    /// A few points of the corner, thrown away. False without the permission.
    static func firstPicture(_ display: CGDirectDisplayID) async -> Bool {
        guard !QuietHarness.on, CGPreflightScreenCaptureAccess(), let all = try? await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true),
              let screen = all.displays.first(where: { $0.displayID == display }) else { return false }
        let config = SCStreamConfiguration()
        config.sourceRect = CGRect(x: 0, y: 0, width: 32, height: 32)
        (config.width, config.height) = (32, 32)
        return (try? await SCScreenshotManager.captureImage(contentFilter: SCContentFilter(display: screen, excludingWindows: []), configuration: config)) != nil
    }
}
