import CoreGraphics
import Foundation
import Vision

/// On-device text recognition (Apple Vision) for windows whose accessibility tree carries no
/// content, such as WeChat 4.x, canvases and games. Runs locally; nothing leaves the Mac.
enum TextRecognizer {
    static let languages = ["zh-Hans", "zh-Hant", "en-US"]

    /// The figures a game writes in one part of its picture (`area`: left, top, right, bottom, each from 0 to 1): read as they stand, without
    /// a language's guesses. 0.03 to 0.06 s, where the whole window takes 0.2 s and more and turns "0/3" into something else.
    static func figures(_ image: CGImage, _ area: [Double]) throws -> [[String: Any]] {
        let w = Double(image.width), h = Double(image.height), box = CGRect(x: area[0] * w, y: area[1] * h, width: (area[2] - area[0]) * w, height: (area[3] - area[1]) * h).integral
        guard box.width >= 16, box.height >= 8, let cut = image.cropping(to: box) else { throw NativeError.invalidArgs("figures requires an area [left, top, right, bottom] from 0 to 1") }
        // Both ways of reading: the quick one gets short slanted figures ("0/3") right, the exact one a clock.
        return try [true, false].flatMap { try recognize(cut, languages: ["en-US"], correct: false, quick: $0) }.map { var l = $0
            l["x"] = (l["x"] as? Double ?? 0) + box.minX; l["y"] = (l["y"] as? Double ?? 0) + box.minY
            return l }
    }

    /// Each recognized line as `{text, x, y, width, height, confidence}`, in pixels of `image`
    /// with a top-left origin (the same space as a frame, so `[x + width/2, y + height/2]` is a
    /// coordinate click on that text).
    static func recognize(_ image: CGImage, languages: [String] = Self.languages, correct: Bool = true, quick: Bool = false) throws -> [[String: Any]] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = quick ? .fast : .accurate
        request.recognitionLanguages = languages
        request.usesLanguageCorrection = correct
        let handler = VNImageRequestHandler(cgImage: image, options: [:])
        do {
            try handler.perform([request])
        } catch {
            throw NativeError.failed("text recognition failed: \(error.localizedDescription)")
        }
        let w = Double(image.width), h = Double(image.height)
        return (request.results ?? []).compactMap { obs in
            guard let best = obs.topCandidates(1).first else { return nil }
            let text = best.string.trimmingCharacters(in: .whitespacesAndNewlines)
            if text.isEmpty { return nil }
            let box = obs.boundingBox  // normalized, bottom-left origin
            return [
                "text": text,
                "x": (box.minX * w).rounded(),
                "y": ((1 - box.maxY) * h).rounded(),
                "width": (box.width * w).rounded(),
                "height": (box.height * h).rounded(),
                "confidence": (Double(best.confidence) * 100).rounded() / 100,
            ]
        }
    }
}
