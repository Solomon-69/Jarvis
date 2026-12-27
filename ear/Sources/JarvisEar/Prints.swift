import FluidAudio
import Foundation

/// The voiceprint of a piece of sound: 192 numbers that are alike for one person and unlike for two (CAM++, src/voice/whose.js). The model lies
/// in the speech model's folder; without it there are no prints and nothing else changes.
final class Prints {
    private var made: CampPlusEmbedder?
    init(_ folder: URL) {
        guard CampPlusModels.modelsExist(at: folder), let models = try? CampPlusModels.load(from: folder) else { return }
        made = CampPlusEmbedder(models: models)
    }
    var ready: Bool { made != nil }
    func of(_ samples: [Float]) async -> [Float] { (try? await made?.embed(audio: samples)) ?? [] }
}
