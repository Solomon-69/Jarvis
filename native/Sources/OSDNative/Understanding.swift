import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// What a messy spoken request asks for, as short plain commands, one per line ("open Safari", "search YouTube for piano music"): by the
/// language model that comes with macOS 26, on this Mac's own chip, without an account or the internet, in about 0.4 s. The service checks
/// every line against what was really said (src/agent/understand.js) before it does anything with it.
enum Understanding {
    /// Why it cannot be used here, nil when it can.
    static var missing: String? {
        #if canImport(FoundationModels)
        guard #available(macOS 26.0, *) else { return "macOS is older than 26" }
        switch SystemLanguageModel.default.availability {
        case .available: return nil
        case .unavailable(let why): return "\(why)"
        }
        #else
        return "built without it"
        #endif
    }

    static func warm() async { if #available(macOS 26.0, *) { await run { await Reader.shared.warm() } } }

    static func lines(_ text: String) async throws -> [String: Any] {
        if let missing { return ["missing": missing] }
        guard #available(macOS 26.0, *) else { return ["missing": "macOS is older than 26"] }
        let from = Date()
        let out = try await Reader.shared.read(text)
        return ["lines": out.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }, "ms": Int(Date().timeIntervalSince(from) * 1000)]
    }

    private static func run(_ work: () async -> Void) async { await work() }

    static let rules = """
    You rewrite what a person said to their Mac as short plain commands, one per line, in the order said. The words come from speech recognition. Leave out greetings, fillers and the assistant's name (Jarvis, also heard as Java or drives). Repair names heard wrong: Cloud, Clod, clouding and Cloud Code are Claude; Geo guesser is GeoGuessr. Never add a step that was not said. When a step is not one of the forms, write "ask" and the person's own words for that step, complete.
    Forms:
    open NAME
    go to WEBSITE
    search WEBSITE for WORDS
    play WORDS on WEBSITE
    close all apps
    close all apps except NAMES
    hide all apps except NAMES
    hide the other apps
    close NAME
    fill the screen
    put NAME and NAME side by side
    volume up / volume down
    ask WORDS
    """
    static let shots: [(String, String)] = [
        ("um so what I want you to do is I want you to open notes and then uh look up piano music on YouTube", "open Notes\nsearch YouTube for piano music"),
        ("could you get rid of everything that is open apart from Cloud and safari", "close all apps except Claude, Safari"),
        ("minimise everything I'm not using", "hide the other apps"),
        ("hey Jarvis it's open Mail and tell Tom that I will call him back", "open Mail\nask tell Tom that I will call him back"),
        ("I wanted you to make a drawing of a cat", "ask make a drawing of a cat"),
        ("can you make this window take up the whole screen", "fill the screen"),
        ("open the app and then model a small table", "ask open the app and then model a small table"),
        ("how far away is the moon", "ask how far away is the moon"),
        ("no the third one", "ask no the third one"),
    ]
}

#if canImport(FoundationModels)
/// One conversation per request, so that nothing said before colours it. The next one is always read in ahead.
@available(macOS 26.0, *)
private actor Reader {
    static let shared = Reader()
    private var next: LanguageModelSession?
    private let model = SystemLanguageModel(useCase: .general, guardrails: .permissiveContentTransformations)

    private func fresh() -> LanguageModelSession {
        var entries: [Transcript.Entry] = [.instructions(.init(segments: [.text(.init(content: Understanding.rules))], toolDefinitions: []))]
        for (said, plain) in Understanding.shots {
            entries.append(.prompt(.init(segments: [.text(.init(content: said))])))
            entries.append(.response(.init(assetIDs: [], segments: [.text(.init(content: plain))])))
        }
        let s = LanguageModelSession(model: model, tools: [], transcript: Transcript(entries: entries))
        s.prewarm()
        return s
    }

    func warm() { if next == nil { next = fresh() } }

    func read(_ text: String) async throws -> String {
        let s = next ?? fresh()
        next = nil
        defer { next = fresh() }
        return try await s.respond(to: String(text.prefix(400)), options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 90)).content
    }
}
#endif
