import CoreAudio
import CoreGraphics
import Foundation

/// The sound devices of the Mac and the size of what a display shows, changed as System Settings does it.
enum Devices {
    private static func address(_ what: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: what, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    }
    private static let system = AudioObjectID(kAudioObjectSystemObject)

    private static func all() -> [AudioDeviceID] {
        var at = address(kAudioHardwarePropertyDevices), size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system, &at, 0, nil, &size) == noErr else { return [] }
        var list = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
        return AudioObjectGetPropertyData(system, &at, 0, nil, &size, &list) == noErr ? list : []
    }
    private static func name(_ id: AudioDeviceID) -> String {
        var at = address(kAudioObjectPropertyName), size = UInt32(MemoryLayout<CFString?>.size), text: Unmanaged<CFString>?
        return AudioObjectGetPropertyData(id, &at, 0, nil, &size, &text) == noErr ? (text?.takeRetainedValue() as String? ?? "") : ""
    }
    private static func has(_ id: AudioDeviceID, input: Bool) -> Bool {
        var at = address(kAudioDevicePropertyStreams, input ? kAudioObjectPropertyScopeInput : kAudioObjectPropertyScopeOutput), size: UInt32 = 0
        return AudioObjectGetPropertyDataSize(id, &at, 0, nil, &size) == noErr && size > 0
    }
    private static func current(_ what: AudioObjectPropertySelector) -> AudioDeviceID {
        var at = address(what), id = AudioDeviceID(0), size = UInt32(MemoryLayout<AudioDeviceID>.size)
        return AudioObjectGetPropertyData(system, &at, 0, nil, &size, &id) == noErr ? id : 0
    }

    /// Without `to`: the devices and the one in use. With it: that one is used from now on; words of its name are enough.
    static func sound(input: Bool, to: String?) throws -> [String: Any] {
        let what = input ? kAudioHardwarePropertyDefaultInputDevice : kAudioHardwarePropertyDefaultOutputDevice
        let list = all().filter { has($0, input: input) }, was = name(current(what))
        guard let to, !to.isEmpty else { return ["devices": list.map(name), "now": was] }
        let words = to.lowercased().split(separator: " ")
        guard var id = list.first(where: { d in let n = name(d).lowercased(); return words.allSatisfy { n.contains($0) } }) else { throw NativeError.notFound("no such sound device; there are: " + list.map(name).joined(separator: ", ")) }
        var at = address(what)
        guard AudioObjectSetPropertyData(system, &at, 0, nil, UInt32(MemoryLayout<AudioDeviceID>.size), &id) == noErr, current(what) == id else { throw NativeError.failed("the sound device did not change") }
        return ["now": name(id), "was": was]
    }

    /// One step bigger (-1) or smaller (1) for everything on the main display, among the sizes that stay sharp. Step 0 only reads.
    static func scale(step: Int, width: Int? = nil) throws -> [String: Any] {
        let id = CGMainDisplayID(), options = [kCGDisplayShowDuplicateLowResolutionModes: true] as CFDictionary
        guard let now = CGDisplayCopyDisplayMode(id), let modes = CGDisplayCopyAllDisplayModes(id, options) as? [CGDisplayMode] else { throw NativeError.failed("the display tells no sizes") }
        let shape = Double(now.width) / Double(now.height)
        var seen = Set<Int>()
        let sharp = modes.filter { $0.isUsableForDesktopGUI() && $0.pixelWidth == $0.width * 2 && abs(Double($0.width) / Double($0.height) - shape) < 0.01 && $0.refreshRate == now.refreshRate }
            .sorted { $0.width < $1.width }.filter { seen.insert($0.width).inserted }
        let at = sharp.firstIndex { $0.width == now.width } ?? 0, next = width.flatMap { w in sharp.firstIndex { $0.width == w } } ?? at + step
        if next == at { return ["width": now.width, "sizes": sharp.map(\.width)] }
        guard sharp.indices.contains(next) else { throw NativeError.notFound(step < 0 ? "it is as big as it gets" : "it is as small as it gets") }
        var config: CGDisplayConfigRef?
        CGBeginDisplayConfiguration(&config)
        CGConfigureDisplayWithDisplayMode(config, id, sharp[next], nil)
        guard CGCompleteDisplayConfiguration(config, .permanently) == .success else { throw NativeError.failed("the display kept its size") }
        return ["width": sharp[next].width, "was": now.width]
    }
}
