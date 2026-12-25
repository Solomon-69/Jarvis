// The app's own ear (WakeEar, AppleASR, WakePhrase) fed with a recording at the speed of life, without the app: prints the second of each call.
import AVFoundation
import Foundation

enum SpeechInput {
    static func rms(_ b: AVAudioPCMBuffer) -> CGFloat {
        guard let d = b.floatChannelData?[0], b.frameLength > 0 else { return 0 }
        var sum: Float = 0
        for i in 0..<Int(b.frameLength) { sum += d[i] * d[i] }
        return CGFloat(min(1, sqrt(sum / Float(b.frameLength)) * 12))
    }
}
enum SpeechLanguage {
    static let automatic = ""
    static func locales(for _: String) -> [Locale] { [Locale(identifier: ProcessInfo.processInfo.environment["EAR_LOCALE"] ?? "fr-FR")] }
}
enum ListeningLog { static func note(_ line: String) { FileHandle.standardError.write(Data((line + "\n").utf8)) } }
extension String { init(ui: String.LocalizationValue) { self = String(localized: ui) } }

@main enum Bench {
    static func main() async throws {
        let file = try AVAudioFile(forReading: URL(fileURLWithPath: CommandLine.arguments[1])), format = file.processingFormat
        let frames = AVAudioFrameCount(format.sampleRate / 20), start = Date()
        let ear = WakeEar(await WakeEar.offered(), heard: { _ in print(String(format: "%.2f", Date().timeIntervalSince(start))); fflush(stdout) })
        var n = 0.0
        while file.framePosition < file.length {
            guard let b = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { break }
            try file.read(into: b, frameCount: frames)
            ear.hear(b)
            n += 1
            if Int(n) % 40 == 0 { ear.refresh() }
            let wait = start.addingTimeInterval(n / 20).timeIntervalSinceNow
            if wait > 0 { try await Task.sleep(for: .seconds(wait)) }
        }
        try await Task.sleep(for: .seconds(2))
    }
}
