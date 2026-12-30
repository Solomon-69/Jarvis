// The word under the orb, from the request to the end: what Jarvis does at this moment.
enum StatusWord: String {
    case doing, speaking, listening, ear, working

    /// A step under way comes first ("Drawing a fox"), also while Jarvis says a word about it; then its voice, then the open ear.
    static func now(doing: Bool, running: Bool, speaking: Bool, listening: Bool, onlyEar: Bool) -> StatusWord {
        if doing { return .doing }
        if speaking { return .speaking }
        if listening, !running { return .listening }
        return onlyEar && !running ? .ear : .working
    }
}
