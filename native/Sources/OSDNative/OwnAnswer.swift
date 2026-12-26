import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// An answer to a plain question from the model that macOS itself has, on this Mac: for when no AI is connected or the internet is off. It is a
/// small model, so it is told to say so when it does not know, and it gets no access to anything.
enum OwnAnswer {
    private static let unknown = "UNKNOWN"

    static func answer(_ question: String) async -> [String: Any] {
        guard Understanding.missing == nil else { return ["missing": Understanding.missing ?? ""] }
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *) {
            let session = LanguageModelSession(instructions: """
            You answer a question that was spoken aloud. Answer in one or two short, plain sentences, in the language of the question. \
            Answer well-known facts, translations, definitions, simple explanations and short texts directly: "Who wrote Hamlet?" is "William Shakespeare." When the answer needs the internet, news, prices, the weather, live results, anything after 2024, \
            or anything about this person, their computer or their files, or when it is so rare that you would have to guess, reply with the one word \(unknown).
            """)
            do {
                let text = try await session.respond(to: String(question.prefix(600)), options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 160)).content.trimmingCharacters(in: .whitespacesAndNewlines)
                return text.isEmpty || text.uppercased().contains(unknown) ? ["unknown": true] : ["text": text]
            } catch { return ["unknown": true] }
        }
        #endif
        return ["missing": "macOS 26 or later is needed"]
    }
}
