import CoreGraphics
import Foundation

extension Router {
    /// "frame" with live: the last picture of the window's running view, for a game that is looked at many times a second (a picture of its own takes
    /// about 160 ms, 30 December 2026). One pixel for each point, or `max_width`; with `figures` only what they say.
    func liveFrame(_ app: ResolvedApp, _ window: WindowInfo, _ req: [String: Any]) async throws -> [String: Any] {
        let full = try await LiveView.image(pid: app.pid, window: window)
        await ShareIndicator.shared.show(pid: app.pid, window: window.id, replace: true)
        if let area = (req["figures"] as? [NSNumber])?.map(\.doubleValue), area.count >= 4 {
            let text = try stride(from: 0, to: area.count - 3, by: 4).flatMap { try TextRecognizer.figures(full, Array(area[$0..<($0 + 4)])) }
            return ["png": "", "width": full.width, "height": full.height, "text": text, "live": true]
        }
        let image = Self.scaled(full, to: intVal(req["max_width"]))
        return ["png": try FrameCapture.encodePNG(image).base64EncodedString(), "width": image.width, "height": image.height, "live": true]
    }

    private static func scaled(_ image: CGImage, to width: Int?) -> CGImage {
        guard let width, width > 0, width < image.width else { return image }
        let height = max(1, image.height * width / image.width)
        guard let c = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return image }
        c.interpolationQuality = .low
        c.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        return c.makeImage() ?? image
    }
}
