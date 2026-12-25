// Is another app recording from the microphone right now (dictation into Claude, a call)? Then words without "Hey
// Jarvis" are for that app. macOS says which processes take sound in; Apple's own listeners (Siri) do not count.
import CoreAudio
import Foundation

enum MicUsers {
    private static let ignored = ["com.apple.corespeech", "com.apple.siri", "com.apple.assistant", "com.apple.audio", "com.apple.speech", "com.apple.accessibility", "systemsoundserverd"]

    /// Bundle ids of the other processes recording now.
    static func others() -> [String] {
        guard #available(macOS 14.2, *) else { return [] }
        let system = AudioObjectID(kAudioObjectSystemObject)
        var list = address(kAudioHardwarePropertyProcessObjectList), size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system, &list, 0, nil, &size) == noErr, size > 0 else { return [] }
        var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
        guard AudioObjectGetPropertyData(system, &list, 0, nil, &size, &ids) == noErr else { return [] }
        return ids.compactMap { id in
            guard number(id, kAudioProcessPropertyIsRunningInput) == 1, number(id, kAudioProcessPropertyPID) != UInt32(getpid()) else { return nil }
            let name = bundle(id)
            return ignored.contains { name.lowercased().hasPrefix($0) } ? nil : name
        }
    }

    private static func address(_ s: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: s, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    }
    private static func number(_ id: AudioObjectID, _ s: AudioObjectPropertySelector) -> UInt32? {
        var a = address(s), v: UInt32 = 0, size = UInt32(MemoryLayout<UInt32>.size)
        return AudioObjectGetPropertyData(id, &a, 0, nil, &size, &v) == noErr ? v : nil
    }
    private static func bundle(_ id: AudioObjectID) -> String {
        var a = address(kAudioProcessPropertyBundleID), size = UInt32(MemoryLayout<CFString?>.size)
        var v: Unmanaged<CFString>?
        guard AudioObjectGetPropertyData(id, &a, 0, nil, &size, &v) == noErr, let v else { return "" }
        return v.takeRetainedValue() as String
    }
}
