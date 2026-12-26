// What scripted checks read of the app: the words heard, what Jarvis says aloud and until when, and what stands under the orb. Each line begins
// with the time to a thousandth of a second. Nothing is written unless OPENSKYDIVE_VOICE_LOG names a file, so a normal start leaves no trace. With
// OPENSKYDIVE_MIC_KEEP=1 as well, what the microphone heard is kept beside it, to be listened to again in silence with another speech model.
import AVFoundation

enum CheckLog {
    private static let path = ProcessInfo.processInfo.environment["OPENSKYDIVE_VOICE_LOG"]
    static var on: Bool { path != nil }

    static func note(_ line: String) {
        guard let path, let file = FileHandle(forWritingAtPath: path) ?? (FileManager.default.createFile(atPath: path, contents: nil) ? FileHandle(forWritingAtPath: path) : nil) else { return }
        file.seekToEndOfFile()
        file.write(Data(String(format: "%.3f %@\n", Date().timeIntervalSince1970, line.replacingOccurrences(of: "\n", with: " ")).utf8))
        try? file.close()
    }

    private static let keeps = path != nil && ProcessInfo.processInfo.environment["OPENSKYDIVE_MIC_KEEP"] == "1"
    nonisolated(unsafe) private static var sound: AVAudioFile?

    /// Under the microphone's lock.
    static func keep(_ buffer: AVAudioPCMBuffer) {
        guard keeps, let path else { return }
        if sound == nil || sound?.processingFormat != buffer.format {
            note("mic begins")
            sound = try? AVAudioFile(forWriting: URL(fileURLWithPath: "\(path).\(Int(Date().timeIntervalSince1970)).caf"), settings: buffer.format.settings, commonFormat: buffer.format.commonFormat, interleaved: buffer.format.isInterleaved)
        }
        try? sound?.write(from: buffer)
    }
}
