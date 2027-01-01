// The letters in a picture, read on this Mac before it is drawn after: the name of a picture agency laid over a photo must never end up in a drawing (src/drawing/marks.js).
import AppKit
import Vision

/// The careful reader takes long the very first time on a Mac (77 s measured), so it is woken when Jarvis starts and when the board opens. The quick one is never
/// used instead: it read "rqdk JIJN" where "iStock, Credit: JUN LI" stood (1 Jan 2027).
enum Reader {
    static func wake() {
        guard let c = CGContext(data: nil, width: 64, height: 64, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue), let image = c.makeImage() else { return }
        _ = read(image)
    }
}

private func read(_ image: CGImage) -> [String]? {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false // names are not words
    guard (try? VNImageRequestHandler(cgImage: image, options: [:]).perform([request])) != nil else { return nil }
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
}

func letters(in data: Data) -> [String]? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                                                       kCGImageSourceThumbnailMaxPixelSize: 2000] as CFDictionary) else { return nil }
    return read(image)
}
