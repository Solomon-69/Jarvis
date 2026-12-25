// Pictures out of a film file, with Apple's own decoder, so nothing has to be installed for it: op "film" gives the mean colour of
// frames at even steps (to find where a colour starts), or one sheet of small frames to look at.
import AVFoundation
import CoreGraphics
import Foundation
import ImageIO

enum Film {
    static let most = 1200

    /// `times`: which frames. `side`: each frame's width. `sheet`: columns of a contact sheet, or nil for mean colours only.
    static func read(path: String, times: [Double], side: Int, sheet: Int?) async throws -> [String: Any] {
        guard !times.isEmpty, times.count <= most else { throw NativeError.invalidArgs("film needs 1 to \(most) times") }
        let maker = AVAssetImageGenerator(asset: AVURLAsset(url: URL(fileURLWithPath: path)))
        maker.appliesPreferredTrackTransform = true
        maker.maximumSize = CGSize(width: side, height: side)
        maker.requestedTimeToleranceBefore = .zero
        maker.requestedTimeToleranceAfter = .zero
        var found: [Double: CGImage] = [:]
        for await r in maker.images(for: times.map { CMTime(seconds: $0, preferredTimescale: 600) }) {
            if case .success(let asked, let image, _) = r { found[(asked.seconds * 1000).rounded()] = image }
        }
        guard !found.isEmpty else { throw NativeError.failed("no picture could be read from this film") }
        let frames = times.map { found[($0 * 1000).rounded()] }
        var out: [String: Any] = ["colors": frames.map { $0.flatMap(mean) ?? [] }]
        if let cols = sheet, let first = found.values.first, let jpeg = tile(frames, cols: cols, w: first.width, h: first.height) { out["jpeg"] = jpeg.base64EncodedString() }
        return out
    }

    private static func mean(_ image: CGImage) -> [Int]? {
        var px = [UInt8](repeating: 0, count: 64 * 4)
        let ok = px.withUnsafeMutableBytes { b -> Bool in
            guard let c = CGContext(data: b.baseAddress, width: 8, height: 8, bitsPerComponent: 8, bytesPerRow: 32, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
            c.interpolationQuality = .medium
            c.draw(image, in: CGRect(x: 0, y: 0, width: 8, height: 8))
            return true
        }
        guard ok else { return nil }
        return (0..<3).map { k in stride(from: k, to: 256, by: 4).reduce(0) { $0 + Int(px[$1]) } / 64 }
    }

    private static func tile(_ frames: [CGImage?], cols: Int, w: Int, h: Int) -> Data? {
        let rows = (frames.count + cols - 1) / cols
        guard let c = CGContext(data: nil, width: cols * w, height: rows * h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        for (i, f) in frames.enumerated() { if let f { c.draw(f, in: CGRect(x: (i % cols) * w, y: (rows - 1 - i / cols) * h, width: w, height: h)) } }
        let data = NSMutableData()
        guard let image = c.makeImage(), let d = CGImageDestinationCreateWithData(data, "public.jpeg" as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(d, image, [kCGImageDestinationLossyCompressionQuality: 0.7] as CFDictionary)
        return CGImageDestinationFinalize(d) ? data as Data : nil
    }
}
