// The letters in a picture, read on this Mac before it is drawn after: the name of a picture agency laid over a photo must never end up in a drawing (src/drawing/marks.js).
import AppKit
import Vision

/// The careful reader takes long the very first time on a Mac (77 s measured), so it is woken when the board opens; until it is awake the quick one reads.
enum Reader {
    private static let lock = NSLock()
    private static var ready = false
    static var awake: Bool { lock.withLock { ready } }
    static func wake() {
        guard let c = CGContext(data: nil, width: 64, height: 64, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue), let image = c.makeImage(),
              read(image, .accurate) != nil else { return }
        lock.withLock { ready = true }
    }
}

private func read(_ image: CGImage, _ level: VNRequestTextRecognitionLevel) -> [String]? {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = level
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false // names are not words
    guard (try? VNImageRequestHandler(cgImage: image, options: [:]).perform([request])) != nil else { return nil }
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
}

func letters(in data: Data) -> [String]? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                                                       kCGImageSourceThumbnailMaxPixelSize: 2000] as CFDictionary) else { return nil }
    return read(image, Reader.awake ? .accurate : .fast)
}
