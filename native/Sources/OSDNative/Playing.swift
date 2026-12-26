import CoreAudio
import Foundation

/// Does sound come out of an app right now? Asked of Core Audio's list of processes (macOS 14.4 and later); unknown counts as yes.
enum Playing {
    static func sound(pid: pid_t) -> Bool {
        guard #available(macOS 14.4, *) else { return true }
        var id = AudioObjectID(kAudioObjectUnknown), who = pid, size = UInt32(MemoryLayout<AudioObjectID>.size)
        var find = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyTranslatePIDToProcessObject, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &find, UInt32(MemoryLayout<pid_t>.size), &who, &size, &id) == noErr else { return true }
        guard id != kAudioObjectUnknown else { return false } // it has never had anything to do with sound
        var on: UInt32 = 0
        size = UInt32(MemoryLayout<UInt32>.size)
        var running = AudioObjectPropertyAddress(mSelector: kAudioProcessPropertyIsRunningOutput, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        return AudioObjectGetPropertyData(id, &running, 0, nil, &size, &on) != noErr || on != 0
    }
}
