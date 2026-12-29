// Global hotkeys through Carbon RegisterEventHotKey: works while other apps are frontmost and needs
// no Accessibility grant. Also a SwiftUI recorder for the settings window.
import AppKit
import Carbon.HIToolbox
import SwiftUI

@MainActor
final class HotkeyCenter {
    private var refs: [EventHotKeyRef] = []
    private var actions: [UInt32: () -> Void] = [:]
    private var nextID: UInt32 = 1
    private var handler: EventHandlerRef?
    /// Runs before a hotkey's action. macOS keeps a hotkey's key-down from event taps, so the voice key
    /// would see ⌃Space as ⌃ pressed alone; VoiceKeyMonitor drops that press here.
    static var willFire: (() -> Void)?

    init() {
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let me = Unmanaged.passUnretained(self).toOpaque()
        InstallEventHandler(GetApplicationEventTarget(), { _, event, ctx in
            var id = EventHotKeyID()
            GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                              nil, MemoryLayout<EventHotKeyID>.size, nil, &id)
            let center = Unmanaged<HotkeyCenter>.fromOpaque(ctx!).takeUnretainedValue()
            let keyID = id.id
            Task { @MainActor in
                HotkeyCenter.willFire?()
                center.actions[keyID]?()
            }
            return noErr
        }, 1, &spec, me, &handler)
    }

    /// False when macOS refuses the combo (another app registered it first).
    @discardableResult
    func register(_ combo: KeyCombo, action: @escaping () -> Void) -> Bool {
        var ref: EventHotKeyRef?
        let id = EventHotKeyID(signature: OSType(0x4F534B44), id: nextID) // 'OSKD'
        let status = RegisterEventHotKey(combo.keyCode, combo.modifiers, id, GetApplicationEventTarget(), 0, &ref)
        guard status == noErr, let ref else {
            NSLog("Jarvis: hotkey \(combo.display) unavailable (\(status))")
            return false
        }
        refs.append(ref)
        actions[nextID] = action
        nextID += 1
        return true
    }

    /// Probes whether macOS allows registering `combo` right now without keeping it bound.
    static func canRegister(_ combo: KeyCombo) -> Bool {
        var ref: EventHotKeyRef?
        let id = EventHotKeyID(signature: OSType(0x4F534B50), id: 0x7FFF) // 'OSKP' probe
        let status = RegisterEventHotKey(combo.keyCode, combo.modifiers, id, GetApplicationEventTarget(), 0, &ref)
        if status == noErr, let ref {
            UnregisterEventHotKey(ref)
            return true
        }
        return false
    }

    func unregisterAll() {
        refs.forEach { UnregisterEventHotKey($0) }
        refs.removeAll()
        actions.removeAll()
    }
}

/// Click, then press the new shortcut. Esc alone cancels; a shortcut needs at least one of ⌃ ⌥ ⌘.
struct HotkeyRecorder: View {
    @Binding var combo: KeyCombo
    @State private var recording = false
    @State private var monitor: Any?

    var body: some View {
        Button(action: toggle) {
            if recording { Text("Press a shortcut…").font(.system(size: 12.5, weight: .medium)).foregroundStyle(.secondary).frame(height: 26) } else {
                HStack(spacing: 4) { ForEach(Array(Self.keys(combo.display).enumerated()), id: \.offset) { cap($1) } }.contentShape(Rectangle())
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(combo.display)
        .onDisappear(perform: stop)
    }

    /// "⌃⌥Esc" as its keys: ⌃, ⌥, Esc.
    static func keys(_ display: String) -> [String] {
        let marks = display.prefix { "⌃⌥⇧⌘".contains($0) }, rest = display.dropFirst(marks.count)
        return marks.map(String.init) + (rest.isEmpty ? [] : [String(rest)])
    }

    private func cap(_ key: String) -> some View {
        Text(key).font(.system(size: 12.5, weight: .medium, design: .rounded)).padding(.horizontal, 7).frame(minWidth: 26, minHeight: 26)
            .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Color.primary.opacity(0.1)))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Color.primary.opacity(0.08)))
    }

    private func toggle() { recording ? stop() : start() }

    private func start() {
        recording = true
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            let flags = event.modifierFlags.intersection([.control, .option, .command, .shift])
            if event.keyCode == UInt16(kVK_Escape) && flags.isEmpty { stop(); return nil }
            guard !flags.intersection([.control, .option, .command]).isEmpty else { return nil }
            var mods: UInt32 = 0
            if flags.contains(.control) { mods |= UInt32(controlKey) }
            if flags.contains(.option) { mods |= UInt32(optionKey) }
            if flags.contains(.shift) { mods |= UInt32(shiftKey) }
            if flags.contains(.command) { mods |= UInt32(cmdKey) }
            combo = KeyCombo(keyCode: UInt32(event.keyCode), modifiers: mods)
            stop()
            return nil
        }
    }

    private func stop() {
        recording = false
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
    }
}
