// "When I clap, pause the video": while such a wish stands (src/agent/sound-rules.js), the app listens for that sound and tells the service,
// which does the words. With no wish the microphone is not used for this at all. The pill at the orb shows that it listens, and ends it.
import AVFoundation

@MainActor
final class SoundEar: ObservableObject {
    struct Rule: Equatable, Decodable { let sound: String, ids: [String], words: String, times: Int, once: Bool }
    static let shared = SoundEar()

    @Published private(set) var rules: [Rule] = []
    /// Posts to the service (AgentClient).
    var tell: (_ body: [String: Any]) -> Void = { _ in }
    /// Jarvis speaks or hears a request: a tap in the voice is no sound to act on.
    var busy: () -> Bool = { false }
    private var mic: UUID?
    private let queue = DispatchQueue(label: "jarvis.sounds", qos: .userInitiated)

    /// "Clap: pause the video", for the pill.
    var line: String? {
        guard let r = rules.first else { return nil }
        return "\(r.sound.capitalized)\(r.times == 2 ? " twice" : r.times == 3 ? " three times" : ""): \(r.words)"
    }

    func set(_ now: [Rule]) {
        guard now != rules else { return }
        rules = now
        listen()
    }

    /// The stop button, and the end of the app.
    func stop() { guard !rules.isEmpty else { return }; set([]); tell(["stop": true]) }

    private func listen() {
        if let mic { Microphone.shared.remove(mic) }
        mic = nil
        guard !rules.isEmpty else { return }
        let watch = SoundWatch(rules.map { .init(sound: $0.sound, ids: $0.ids) }) { sound, _, _ in
            Task { @MainActor in SoundEar.shared.heard(sound) }
        }
        guard watch.works else { return }
        let queue = queue
        mic = try? Microphone.shared.add { buffer in queue.async { watch.hear(buffer) } }
    }

    private func heard(_ sound: String) {
        guard rules.contains(where: { $0.sound == sound }), !busy() else { return }
        tell(["heard": sound])
    }
}
