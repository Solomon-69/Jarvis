// What is under the orb: a picture of the windows below it, without the orb itself, the wallpaper, menus and notices, and the word of
// the app in front about a place. Pictures stay in memory for the moment of the sum; nothing is kept or sent.
import AppKit
import ApplicationServices
import ScreenCaptureKit

enum OrbSight {
    /// The screen (or `part` of it, in points from its top left), one pixel a point. Nil without the Screen Recording permission.
    static func look(_ display: CGDirectDisplayID, part: CGRect? = nil) async -> OrbRoom? {
        guard !QuietHarness.on, CGPreflightScreenCaptureAccess(), let all = try? await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true),
              let screen = all.displays.first(where: { $0.displayID == display }) else { return nil }
        let own = ProcessInfo.processInfo.processIdentifier, wallpaper = Int(CGWindowLevelForKey(.desktopWindow)), top = Int(CGWindowLevelForKey(.floatingWindow))
        let below = all.windows.filter { $0.owningApplication?.processID != own && $0.windowLayer > wallpaper && $0.windowLayer <= top }
        let config = SCStreamConfiguration(), area = part ?? CGRect(x: 0, y: 0, width: screen.width, height: screen.height)
        config.sourceRect = area
        config.width = Int(area.width)
        config.height = Int(area.height)
        config.showsCursor = false
        config.ignoreShadowsDisplay = true
        guard let image = try? await SCScreenshotManager.captureImage(contentFilter: SCContentFilter(display: screen, including: below), configuration: config) else { return nil }
        return room(of: image)
    }

    private static func room(of image: CGImage) -> OrbRoom? {
        let w = image.width, h = image.height
        guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue), let data = ctx.data else { return nil }
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        return OrbRoom(rgba: data.assumingMemoryBound(to: UInt8.self), width: w, height: h, rowBytes: ctx.bytesPerRow)
    }

    private static let controls: Set<String> = ["AXButton", "AXMenuButton", "AXPopUpButton", "AXCheckBox", "AXRadioButton", "AXTextField", "AXComboBox", "AXSlider", "AXLink",
                                                "AXIncrementor", "AXColorWell", "AXDisclosureTriangle", "AXScrollBar", "AXTabGroup", "AXSearchField", "AXSwitch"]
    private static let contents: Set<String> = ["AXTextArea", "AXCell", "AXRow", "AXTable", "AXOutline", "AXList", "AXWebArea", "AXStaticText", "AXImage", "AXLayoutArea", "AXGrid"]

    /// Asks the app about the middle and four points round it: a button without a picture, or an empty field, is not in the picture.
    static func under(_ p: CGPoint, of pid: pid_t, radius: CGFloat) -> OrbUnder {
        guard AXIsProcessTrusted() else { return .nothing }
        let app = AXUIElementCreateApplication(pid), d = radius * 0.7
        AXUIElementSetMessagingTimeout(app, 0.15)
        var found = OrbUnder.nothing
        for (dx, dy) in [(0, 0), (-d, 0), (d, 0), (0, -d), (0, d)] as [(CGFloat, CGFloat)] {
            var el: AXUIElement?, role: CFTypeRef?
            let e = AXUIElementCopyElementAtPosition(app, Float(p.x + dx), Float(p.y + dy), &el)
            if e == .cannotComplete { return found } // too busy to answer: the picture decides
            guard e == .success, let el, AXUIElementCopyAttributeValue(el, kAXRoleAttribute as CFString, &role) == .success, let role = role as? String else { continue }
            if controls.contains(role) { return .control }
            if contents.contains(role) { found = .content }
        }
        return found
    }

    /// The frame of the front window of `pid`: when it changes, the layout has.
    static func window(of pid: pid_t) -> CGRect? {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        let front = list.first { $0[kCGWindowOwnerPID as String] as? pid_t == pid && $0[kCGWindowLayer as String] as? Int == 0 }
        return (front?[kCGWindowBounds as String] as? NSDictionary).flatMap { CGRect(dictionaryRepresentation: $0) }
    }
}
