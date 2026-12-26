import CoreML
import FluidAudio
import Foundation

final class ParakeetEar: Ear {
    private let asr = AsrManager(), version: AsrModelVersion, most: Int, weight: Float
    init(_ folder: URL, _ name: String, units: MLComputeUnits, most: Int, weight: Float) async throws {
        version = name == "v2" ? .v2 : name == "v3" ? .v3 : .ultra
        self.most = most; self.weight = weight
        try await asr.loadModels(try AsrModels.loadLocal(from: folder, version: version, encoderComputeUnits: units))
    }
    func hear(_ samples: [Float]) async throws -> String {
        var state = TdtDecoderState.make(decoderLayers: version.decoderLayers)
        return try await asr.transcribe(samples, decoderState: &state, language: nil).text
    }
    func names(_ list: [String]) async { await asr.setCustomVocabulary(list.prefix(most).map { CustomVocabularyTerm(text: $0, weight: weight) }) }
}

/// Cohere Transcribe 2.0 Nano (450 million parameters, Apache-2.0): takes the sentence as a whole and finds out the language by itself.
final class NanoEar: Ear {
    private let models: CoherePipeline.LoadedModels, pipeline = CoherePipeline()
    private static let longest = 34 * 16000
    init(_ folder: URL, units: MLComputeUnits) async throws {
        models = try await CoherePipeline.loadModels(encoderDir: folder, decoderDir: folder, vocabDir: folder, model: .transcribe2Nano, computeUnits: units, wordTimestamps: false)
    }
    func hear(_ samples: [Float]) async throws -> String {
        let language = ProcessInfo.processInfo.environment["JARVIS_EAR_LANGUAGE"].flatMap { CohereAsrConfig.Language(rawValue: $0) }
        if samples.count <= Self.longest { return try await pipeline.transcribe(audio: samples, models: models, language: language, transcriptMode: .clean).text }
        return try await pipeline.transcribeLong(audio: samples, models: models, language: language, transcriptMode: .clean).text
    }
    func names(_ list: [String]) async {}
}
