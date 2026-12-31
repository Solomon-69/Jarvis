// Which of several photos shows the thing best: recognised as such, large, whole, clear and good to look at. By the Mac's own picture recognition.
import AppKit
import Vision

struct Judge {
    let wanted: [String]
    /// The thing itself, without the place it is in: a golf course has woods, but no tiger.
    var thing: [String] = []
    private static let people: Set<String> = ["man", "woman", "girl", "boy", "person", "people", "child", "baby", "lady", "portrait", "face", "king", "queen", "prince", "princess", "president", "actor", "actress", "singer", "grandmother", "grandfather", "dancer", "bride", "soldier", "farmer", "monk", "clown", "men", "women", "children"]

    private static func stem(_ word: String) -> String {
        var w = word.lowercased()
        if w.hasSuffix("ies") { w.removeLast(3); return w + "y" }
        if w.count > 3, w.hasSuffix("s"), !w.hasSuffix("ss") { w.removeLast() }
        return w
    }

    /// Good to look at (-1 to 1), and whether it is only of use (a receipt, a screenshot). From macOS 15 on.
    private static func taste(_ handler: VNImageRequestHandler) -> (Double, Bool) {
        guard #available(macOS 15, *) else { return (0, false) }
        let request = VNCalculateImageAestheticsScoresRequest()
        try? handler.perform([request])
        return (Double(request.results?.first?.overallScore ?? 0), request.results?.first?.isUtility == true)
    }

    /// Higher is better; nil when it is no picture.
    func score(_ data: Data) -> (total: Double, why: String, other: Bool)? {
        guard let image = NSBitmapImageRep(data: data)?.cgImage else { return nil }
        let faces = VNDetectFaceRectanglesRequest(), things = VNGenerateObjectnessBasedSaliencyImageRequest(), names = VNClassifyImageRequest(), text = VNDetectTextRectanglesRequest()
        let handler = VNImageRequestHandler(cgImage: image)
        for request in [faces, things, names, text] as [VNRequest] { try? handler.perform([request]) }
        let (good, useful) = Self.taste(handler)
        let words = Set(wanted.map(Self.stem)), itself = thing.isEmpty ? words : Set(thing.map(Self.stem))
        // What it is: only the names Vision has can speak for a picture.
        let known = (names.results ?? []).filter { !itself.isDisjoint(with: $0.identifier.split(separator: "_").map { Self.stem(String($0)) }) }
        let seen = Double(known.map(\.confidence).max() ?? 0), couldSee = !known.isEmpty
        // Something else than what was asked for: Vision knows the thing by name and sees nothing of it (an oil platform called "Thunder Horse" for a horse).
        let boxes = (things.results?.first?.salientObjects ?? []).map(\.boundingBox)
        let main = boxes.max { $0.width * $0.height < $1.width * $1.height } ?? .zero
        let size = Double(main.width * main.height)
        // Whole: the thing does not run out of the picture on several sides.
        let edges = [main.minX < 0.015, main.maxX > 0.985, main.minY < 0.015, main.maxY > 0.985].filter { $0 }.count
        let face = faces.results?.map { Double($0.boundingBox.height) }.max() ?? 0, person = !words.isDisjoint(with: Self.people)
        // Or somebody's face, where a thing or an animal was asked for that can hardly be seen: a namesake ("Tiger Woods").
        let other = couldSee && (seen < 0.02 || (!person && face > 0.12 && seen < 0.3))
        let written = (text.results ?? []).reduce(0.0) { $0 + Double($1.boundingBox.width * $1.boundingBox.height) }
        var total = good * 1.2
        total += couldSee ? 2.0 * seen - 0.6 : 0
        total += main == .zero ? -0.2 : min(size, 0.45) * 2.4 - (size < 0.06 ? 0.7 : 0)
        total -= Double(edges) * (person ? 0.08 : 0.3)
        if person { total += face == 0 ? -1.2 : min(face, 0.4) * 4 - (face < 0.1 ? 0.8 : 0) }
        total -= (useful ? 0.8 : 0) + min(written * 6, 1.2)
        return (total, String(format: "seen %.2f size %.2f edges %d face %.2f good %.2f text %.3f%@", seen, size, edges, face, good, written, (useful ? " useful" : "") + (other ? " something else" : "")), other)
    }
}
