// The picture to draw from, read on this Mac and kept in memory only: its size on the board, and the places people look at.
import AppKit
import Vision

struct Subject: @unchecked Sendable {
    let width: Int, height: Int
    let rgb: [UInt8]
    /// How much people look at each place, 0 to 255: faces and what stands out.
    let focus: [UInt8]
    /// What is finished at the very end: eyes and mouths, or else what stands out most.
    let last: [UInt8]

    private static func photo(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        return CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                                               kCGImageSourceThumbnailMaxPixelSize: 3000] as CFDictionary)
    }
    /// A picture that was thought up (SVG words), as large as there is room.
    private static func vector(_ data: Data, _ room: CGSize) -> CGImage? {
        guard data.prefix(200).range(of: Data("<svg".utf8)) != nil, let i = NSImage(data: data), i.size.width > 0, i.size.height > 0 else { return nil }
        let k = min(room.width / i.size.width, room.height / i.size.height) * 2, w = Int(i.size.width * k), h = Int(i.size.height * k)
        guard let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
        i.draw(in: NSRect(x: 0, y: 0, width: w, height: h))
        NSGraphicsContext.restoreGraphicsState()
        return c.makeImage()
    }

    /// As large as fits into `room`.
    init?(data: Data, room: CGSize) {
        guard let image = Self.vector(data, room) ?? Self.photo(data), image.width > 8, image.height > 8 else { return nil }
        let k = min(room.width / CGFloat(image.width), room.height / CGFloat(image.height))
        let w = max(8, Int(CGFloat(image.width) * k) / 8 * 8), h = max(8, Int(CGFloat(image.height) * k) / 8 * 8)
        var pixels = [UInt8](repeating: 255, count: w * h * 4)
        guard let c = CGContext(data: &pixels, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        c.setFillColor(.white)
        c.fill(CGRect(x: 0, y: 0, width: w, height: h))
        c.interpolationQuality = .high
        c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        width = w
        height = h
        rgb = (0..<w * h * 3).map { pixels[$0 / 3 * 4 + $0 % 3] }
        (focus, last) = Self.look(image, w, h)
    }

    /// The same picture with something changed in it.
    init?(sheet: Sheet) {
        guard let i = sheet.image else { return nil }
        width = sheet.w
        height = sheet.h
        rgb = sheet.c
        (focus, last) = Self.look(i, sheet.w, sheet.h)
    }

    private static func look(_ image: CGImage, _ w: Int, _ h: Int) -> ([UInt8], [UInt8]) {
        let faces = VNDetectFaceLandmarksRequest(), animals = VNDetectAnimalBodyPoseRequest(), eye = VNGenerateAttentionBasedSaliencyImageRequest()
        for r in [faces, animals, eye] as [VNRequest] { try? VNImageRequestHandler(cgImage: image).perform([r]) }
        var focus = [Float](repeating: 0, count: w * h), last = focus, found = false
        /// A soft round place, `at` and `r` in points from the top left.
        func mark(_ map: inout [Float], _ at: CGPoint, _ rx: CGFloat, _ ry: CGFloat, _ strength: Float) {
            for y in max(0, Int(at.y - ry * 1.5))..<max(0, min(h, Int(at.y + ry * 1.5))) + 0 where rx > 0 && ry > 0 {
                for x in max(0, Int(at.x - rx * 1.5))..<max(max(0, Int(at.x - rx * 1.5)), min(w, Int(at.x + rx * 1.5))) {
                    let u = (CGFloat(x) - at.x) / rx, v = (CGFloat(y) - at.y) / ry, d = Float((u * u + v * v).squareRoot())
                    map[y * w + x] = max(map[y * w + x], strength * min(1, max(0, (1.5 - d) * 2)))
                }
            }
        }
        if let map = eye.results?.first?.pixelBuffer {
            CVPixelBufferLockBaseAddress(map, .readOnly)
            defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
            let mw = CVPixelBufferGetWidth(map), mh = CVPixelBufferGetHeight(map), row = CVPixelBufferGetBytesPerRow(map) / 4
            if let base = CVPixelBufferGetBaseAddress(map)?.assumingMemoryBound(to: Float.self) {
                for y in 0..<h { for x in 0..<w { focus[y * w + x] = 0.5 * min(1, base[min(mh - 1, y * mh / h) * row + min(mw - 1, x * mw / w)]) } }
            }
        }
        for f in faces.results ?? [] where f.confidence > 0.5 {
            let b = f.boundingBox, box = CGRect(x: b.minX * CGFloat(w), y: (1 - b.maxY) * CGFloat(h), width: b.width * CGFloat(w), height: b.height * CGFloat(h))
            mark(&focus, CGPoint(x: box.midX, y: box.midY), box.width * 0.5, box.height * 0.5, 0.8)
            for part in [f.landmarks?.leftEye, f.landmarks?.rightEye, f.landmarks?.outerLips] {
                guard let p = part?.pointsInImage(imageSize: CGSize(width: w, height: h)), let x0 = p.map(\.x).min(), let x1 = p.map(\.x).max(), let y0 = p.map(\.y).min(), let y1 = p.map(\.y).max() else { continue }
                found = true
                let at = CGPoint(x: (x0 + x1) / 2, y: CGFloat(h) - (y0 + y1) / 2)
                mark(&last, at, (x1 - x0) * 0.75, max(y1 - y0, (x1 - x0) * 0.45), 1)
                mark(&focus, at, (x1 - x0) * 0.75, max(y1 - y0, (x1 - x0) * 0.45), 1)
            }
        }
        for a in animals.results ?? [] {
            let p = [VNAnimalBodyPoseObservation.JointName.leftEye, .rightEye, .nose].compactMap { try? a.recognizedPoint($0) }.map { ($0.confidence > 0.3, CGPoint(x: $0.location.x * CGFloat(w), y: (1 - $0.location.y) * CGFloat(h))) }
            let seen = p.filter(\.0).map(\.1)
            guard seen.count > 1 else { continue }
            found = true
            let far = max(12, hypot(seen[0].x - seen[1].x, seen[0].y - seen[1].y))
            for q in seen { mark(&last, q, far * 0.35, far * 0.3, 1); mark(&focus, q, far * 0.5, far * 0.45, 1) }
        }
        if !found, let most = focus.max(), most > 0 { last = focus.map { max(0, ($0 / most - 0.6) * 2.5) } }
        return (focus.map { UInt8(min(1, max(0, $0)) * 255) }, last.map { UInt8(min(1, max(0, $0)) * 255) })
    }
}
