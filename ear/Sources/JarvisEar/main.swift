// JarvisEar <model folder> [ultra|v3|v2]: a speech model on the Neural Engine, for the voice worker (src/voice/neural.js). Nothing is
// downloaded, kept or sent from here. In, on stdin: frames of [kind: UInt32][bytes: UInt32][payload], little-endian.
//   1  audio of the utterance so far, Float32 at 16 kHz     -> {"id":n,"text":"…","ms":12}, n counting these frames from 1
//   2  the names on the screen, a JSON list of strings: they are heard more easily from the next reading on (v3 and ultra)
// Out, on stdout, a line of JSON each; the first is {"ready":true,"ms":…} or {"error":"…"}.
import FluidAudio
import Foundation

private let out = FileHandle.standardOutput
private func say(_ line: [String: Any]) {
    guard var data = try? JSONSerialization.data(withJSONObject: line) else { return }
    data.append(10)
    out.write(data)
}
private func read(_ count: Int) -> Data? {
    var all = Data(capacity: count)
    while all.count < count {
        let some = FileHandle.standardInput.readData(ofLength: count - all.count)
        if some.isEmpty { return nil } // the worker is gone
        all.append(some)
    }
    return all
}
private func since(_ start: Date) -> Int { Int(Date().timeIntervalSince(start) * 1000) }

private enum Limits { static let shortest = 4800, names = 120, frame = 64 << 20; static let weight: Float = Float(ProcessInfo.processInfo.environment["JARVIS_EAR_WEIGHT"] ?? "") ?? 2.5 }

let args = CommandLine.arguments
guard args.count > 1 else { say(["error": "no model folder"]); exit(2) }
let version: AsrModelVersion = args.count > 2 ? (args[2] == "v2" ? .v2 : args[2] == "v3" ? .v3 : .ultra) : .ultra
let units: MLComputeUnitsChoice = MLComputeUnitsChoice(ProcessInfo.processInfo.environment["JARVIS_EAR_UNITS"])

let began = Date()
let asr = AsrManager()
do {
    let models = try AsrModels.loadLocal(from: URL(fileURLWithPath: args[1]), version: version, encoderComputeUnits: units.value)
    try await asr.loadModels(models)
    // The first reading sets the chip up: it is done now, not on the first words.
    var state = TdtDecoderState.make(decoderLayers: version.decoderLayers)
    _ = try? await asr.transcribe([Float](repeating: 0, count: 16000), decoderState: &state, language: nil)
} catch { say(["error": "\(error)"]); exit(1) }
say(["ready": true, "ms": since(began)])

var id = 0
while let head = read(8) {
    let kind = head.withUnsafeBytes { UInt32(littleEndian: $0.loadUnaligned(as: UInt32.self)) }
    let bytes = head.withUnsafeBytes { Int(UInt32(littleEndian: $0.loadUnaligned(fromByteOffset: 4, as: UInt32.self))) }
    guard bytes <= Limits.frame, let body = bytes == 0 ? Data() : read(bytes) else { break }
    if kind == 2 {
        let names = (try? JSONSerialization.jsonObject(with: body) as? [String]) ?? []
        await asr.setCustomVocabulary(names.prefix(Limits.names).map { CustomVocabularyTerm(text: $0, weight: Limits.weight) })
        continue
    }
    guard kind == 1 else { continue }
    id += 1
    let start = Date()
    var samples = body.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }
    if samples.count < Limits.shortest { samples += [Float](repeating: 0, count: Limits.shortest - samples.count) }
    do {
        var state = TdtDecoderState.make(decoderLayers: version.decoderLayers)
        let heard = try await asr.transcribe(samples, decoderState: &state, language: nil)
        say(["id": id, "text": heard.text, "ms": since(start)])
    } catch { say(["id": id, "text": "", "ms": since(start), "error": "\(error)"]) }
}
