// Which of several photos shows the thing best: recognised as such, large, whole, clear and good to look at. By the Mac's own picture recognition.
import AppKit
import Vision

struct Judge {
    let wanted: [String]
    /// The thing itself, without the place it is in: a golf course has woods, but no tiger.
    var thing: [String] = []
    /// Somebody known by name; a name of any kind ("Big Ben"); and only one of it, with nobody else in the picture.
    var person = false, name = false, alone = false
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
    func score(_ data: Data) -> (total: Double, why: String, other: Bool, company: Bool, vague: Bool)? {
        guard let image = NSBitmapImageRep(data: data)?.cgImage else { return nil }
        let faces = VNDetectFaceRectanglesRequest(), things = VNGenerateObjectnessBasedSaliencyImageRequest(), names = VNClassifyImageRequest(), text = VNDetectTextRectanglesRequest(), humans = VNDetectHumanRectanglesRequest(), animals = VNDetectAnimalBodyPoseRequest()
        humans.upperBodyOnly = false
        let handler = VNImageRequestHandler(cgImage: image)
        for request in [faces, things, names, text, humans, animals] as [VNRequest] { try? handler.perform([request]) }
        let (good, useful) = Self.taste(handler)
        let words = Set(wanted.map(Self.stem)), itself = thing.isEmpty ? words : Set(thing.map(Self.stem))
        // What it is: only the names Vision has can speak for a picture.
        let labels = names.results ?? []
        // In a name only the last word can say what it is: "Golden Gate Bridge" is a bridge, "Tiger Woods" no tiger (31 Dec 2026).
        let parts = thing.map(Self.stem), namesakes = person ? itself : name ? Set(parts.dropLast()) : []
        let namesake = Double(labels.filter { namesakes.contains(Self.stem($0.identifier)) }.map(\.confidence).max() ?? 0) > 0.3
        let known = person ? [] : labels.filter { !itself.isDisjoint(with: $0.identifier.split(separator: "_").map { Self.stem(String($0)) }) }
        let seen = Double(known.map(\.confidence).max() ?? 0), couldSee = !known.isEmpty
        // Something else than what was asked for: Vision knows the thing by name and sees nothing of it (an oil platform called "Thunder Horse" for a horse).
        let boxes = (things.results?.first?.salientObjects ?? []).map(\.boundingBox)
        let main = boxes.max { $0.width * $0.height < $1.width * $1.height } ?? .zero
        let size = Double(main.width * main.height)
        // Whole: the thing does not run out of the picture on several sides.
        let edges = [main.minX < 0.015, main.maxX > 0.985, main.minY < 0.015, main.maxY > 0.985].filter { $0 }.count
        let face = faces.results?.map { Double($0.boundingBox.height) }.max() ?? 0, somebody = person || !words.isDisjoint(with: Self.people)
        let tall = (humans.results ?? []).map { Double($0.boundingBox.height) }.sorted(by: >)
        // Or somebody's face, where a thing or an animal was asked for that can hardly be seen: a namesake ("Tiger Woods").
        let other = namesake || (person && face == 0 && tall.isEmpty) || (couldSee && !name && (seen < 0.02 || (!somebody && face > 0.12 && seen < 0.3)))
        // Somebody else as large as the one asked for, or a person beside the animal.
        let heads = (faces.results ?? []).map { Double($0.boundingBox.height) }.sorted(by: >)
        let twoHeads = heads.count > 1 && heads[1] > 0.06 && heads[1] > heads[0] * 0.55, twoBodies = tall.count > 1 && tall[1] > 0.25 && tall[1] > tall[0] * 0.6
        let animal = labels.contains { $0.identifier == "animal" && $0.confidence > 0.3 } && labels.contains { $0.identifier == parts.joined(separator: "_") && $0.confidence > 0.3 }
        // An animal that stands there clearly has a body whose parts can all be named; two that fight or hide have none, or two.
        let bodies = (animals.results ?? []).map { ((try? $0.recognizedPoints(.all)) ?? [:]).values.filter { $0.confidence > 0.3 }.count }.filter { $0 >= 8 }
        let company = alone && (somebody || (name && !heads.isEmpty) ? twoHeads || twoBodies : bodies.count > 1 || (animal && (tall.first ?? 0) > 0.3))
        let written = (text.results ?? []).reduce(0.0) { $0 + Double($1.boundingBox.width * $1.boundingBox.height) }
        var total = good * 1.2
        total += couldSee ? 2.0 * seen - 0.6 : 0
        total += main == .zero ? -0.2 : min(size, 0.45) * 2.4 - (size < 0.06 ? 0.7 : 0)
        total -= Double(edges) * (somebody ? 0.08 : 0.3)
        // Animals, but not one that can be made out: a herd, a race.
        let vague = alone && !somebody && !name && bodies.count != 1 && (!bodies.isEmpty || labels.contains { $0.identifier == "animal" && $0.confidence > 0.1 })
        if alone, !somebody, animal || !bodies.isEmpty { total += bodies.count == 1 ? (bodies[0] >= 16 ? 1.0 : 0.4) : -0.8 }
        if somebody { total += face == 0 ? -1.2 : min(face, 0.4) * 4 - (face < 0.1 ? 0.8 : 0) }
        total -= (useful ? 0.8 : 0) + min(written * 6, 1.2)
        return (total, String(format: "seen %.2f size %.2f edges %d face %.2f good %.2f text %.3f%@", seen, size, edges, face, good, written, (useful ? " useful" : "") + (other ? " something else" : "") + (company ? " company" : "")), other, company, vague)
    }
}
