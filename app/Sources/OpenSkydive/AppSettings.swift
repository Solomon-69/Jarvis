// App-only preferences (UserDefaults). Model, speed and custom instructions live in the service's
// config.json instead (ConfigFile), because the service and the agent loop read them too.
import AppKit
import Carbon.HIToolbox

@MainActor
final class AppSettings: ObservableObject {
    static let shared = AppSettings()
    static let hotkeysChanged = Notification.Name("OpenSkydiveHotkeysChanged")
    private let d = UserDefaults.standard

    /// Ctrl+Space. macOS binds it to "Select the previous input source" by default; that system
    /// shortcut must be off for this one to fire (Settings says so).
    static let defaultLauncher = KeyCombo(keyCode: UInt32(kVK_Space), modifiers: UInt32(controlKey))
    /// Ctrl+Option+Escape.
    static let defaultStop = KeyCombo(keyCode: UInt32(kVK_Escape), modifiers: UInt32(controlKey | optionKey))

    @Published var launcherHotkey: KeyCombo { didSet { save(launcherHotkey, "launcherHotkey"); hotkeysDidChange() } }
    @Published var stopHotkey: KeyCombo { didSet { save(stopHotkey, "stopHotkey"); hotkeysDidChange() } }
    /// The key tapped or held alone for voice input: a VoiceKey raw value, left Control by default.
    @Published var voiceKey: String { didSet { d.set(voiceKey, forKey: "voiceKey"); hotkeysDidChange() } }
    /// Displays of hotkeys that macOS refused to register (another app holds them). Not stored.
    @Published var unavailableHotkeys: Set<String> = []
    @Published var listenOnOpen: Bool { didSet { d.set(listenOnOpen, forKey: "listenOnOpen") } }
    /// What a click on our icon (the Dock tile, RunBadge's mark) opens, set by talking (change_settings icon_click);
    /// nil (never set, or set back to default) follows listenOnOpen, as the click always did.
    @Published var iconClick: IconClick? {
        didSet { if let iconClick { d.set(iconClick.rawValue, forKey: "iconClick") } else { d.removeObject(forKey: "iconClick") } }
    }
    /// An icon click starts voice input.
    var iconClickListens: Bool { iconClick.map { $0 == .voice } ?? listenOnOpen }
    /// "Hey Jarvis" opens a conversation while the app rests (WakeWord); it listens on this Mac only.
    /// Jarvis shows its own pointer and leaves the person's mouse where it is; off: it moves the Mac's pointer.
    @Published var ownPointer: Bool { didSet { d.set(ownPointer, forKey: "ownPointer") } }
    @Published var wakeWord: Bool { didSet { d.set(wakeWord, forKey: "wakeWord") } }
    /// Voice input language: a locale identifier such as "zh-CN", or "" (SpeechLanguage.automatic).
    @Published var speechLanguage: String { didSet { d.set(speechLanguage, forKey: "speechLanguage") } }
    /// Voice engine: "apple" (on-device Speech framework, the default) or a local model ("local:<id>").
    @Published var speechEngine: String { didSet { d.set(speechEngine, forKey: "speechEngine") } }
    /// The user's voice vocabulary (Vocabulary): comma- or newline-separated terms and "heard => meant" fixes.
    @Published var vocabulary: String { didSet { d.set(vocabulary, forKey: "voiceVocabulary") } }
    /// Voice takes are rewritten (recognition errors fixed, fillers dropped) in the intent check's model call.
    @Published var voiceRewrite: Bool { didSet { d.set(voiceRewrite, forKey: "voiceRewrite") } }
    /// Voice mode sends what was heard after this many seconds of quiet (VoicePause, 2 by default; issue #49).
    @Published var voicePause: Double { didSet { d.set(voicePause, forKey: "voicePause") } }
    /// A pointing word heard while listening ("this", "这个") takes a point shot where the pointer is (PointMarks).
    @Published var pointShots: Bool { didSet { d.set(pointShots, forKey: "pointShots") } }
    /// A click while listening also takes a point shot there; the click still reaches the app under it.
    @Published var pointClickMarks: Bool { didSet { d.set(pointClickMarks, forKey: "pointClickMarks") } }
    /// How point shots are forwarded when the user asks: "background" (Orca bot or terminal, the model) or "paste" (into the app named).
    @Published var pointForwardMode: String { didSet { d.set(pointForwardMode, forKey: "pointForwardMode") } }
    /// Play the live-video planner's own voice in the command bar (SpeechOutput.swift); nothing is synthesized here.
    @Published var speakReplies: Bool { didSet { d.set(speakReplies, forKey: "speakReplies"); if !speakReplies { SpeechOutput.shared.stop() } } }
    /// Loudness of that voice, 0…1 (change_settings voice_volume: "小声一点").
    @Published var voiceVolume: Double { didSet { d.set(voiceVolume, forKey: "voiceVolume"); SpeechOutput.shared.volume = Float(voiceVolume) } }
    /// Reserved: the executor moves no visible pointer today; kept for a future native backend.
    /// Hides the Dock for as long as Jarvis runs (DockHiding).
    @Published var hideDock: Bool { didSet { d.set(hideDock, forKey: "hideDock"); if hideDock != oldValue { applyDock() } } }
    /// Jarvis drives over PolyTrack's finish line (agent.finishRaces); off by itself.
    @Published var finishRaces: Bool { didSet { d.set(finishRaces, forKey: "finishRaces") } }
    /// How many apps may be open at once; 0: as many as fit this Mac (src/agent/app-limit.js).
    @Published var clearStage: Bool { didSet { d.set(clearStage, forKey: "clearStage") } }
    @Published var appLimit: Int { didSet { d.set(appLimit, forKey: "appLimit") } }
    @Published var mouseSpeed: Double { didSet { d.set(mouseSpeed, forKey: "mouseSpeed") } }
    @Published var onboardingDone: Bool { didSet { d.set(onboardingDone, forKey: "onboardingDone") } }
    /// Last onboarding page reached before quitting (e.g. macOS "Quit & Reopen" after a permission grant).
    @Published var onboardingPage: Int { didSet { d.set(onboardingPage, forKey: "onboardingPage") } }
    /// What decides, as picked in onboarding (Edition), nil until then: an AI the user has (assistant), or a model of this Mac.
    @Published var assistant: Assistant { didSet { d.set(assistant.rawValue, forKey: "assistant") } }
    @Published var edition: Edition? { didSet { d.set(edition?.rawValue, forKey: "edition") } }
    /// Show the app in the Dock and the app switcher (default), or run from the menu bar only.
    @Published var showInDock: Bool { didSet { d.set(showInDock, forKey: "showInDock"); applyDockPolicy() } }
    /// The command bar's size, text and layout together: 1 is the design size (HUDScale.range).
    @Published var hudScale: Double { didSet { d.set(hudScale, forKey: "hudScale") } }
    /// The command bar's position is locked: a drag does not move it (HUDController.lock). Off by default.
    /// Where the command bar opens while the orb is on: "top" (partly under the orb), "middle" of the screen, or "own", a place the user asked for in words.
    /// A drag moves it for that once only: kept for ever, one slip left it in the middle of the screen (29 Dec 2026).
    @Published var barPlace: String { didSet { d.set(barPlace, forKey: "barPlace") } }
    @Published var barLocked: Bool { didSet { d.set(barLocked, forKey: "barLocked") } }
    /// Seconds a finished run's result stays on screen before it fades (OutputExpiry.range, 5 by default).
    @Published var messageSeconds: Int { didSet { d.set(messageSeconds, forKey: "messageSeconds") } }
    /// Results show under the command bar or RunBadge, where the user looks (default); off: where the run acted.
    @Published var resultsAtBar: Bool { didSet { d.set(resultsAtBar, forKey: "resultsAtBar") } }
    /// The small blob at the top of the screen and the Mac's own pointer (default); off: the original bar and agent cursors.
    @Published var blob: Bool { didSet { d.set(blob, forKey: "blob") } }
    /// Where the user dragged the orb, as shares of the screen's width and height; nil: it makes room by itself (OrbKeeper).
    /// The orb's place under the menu bar: "centre" (below the notch), "left" or "right". It never leaves it by itself.
    @Published var orbSide: String { didSet { d.set(orbSide, forKey: "orbSide") } }

    /// Port of the service. OPENSKYDIVE_PORT wins, then the stored value, then 18950.
    var servicePort: Int {
        if let env = ProcessInfo.processInfo.environment["OPENSKYDIVE_PORT"], let p = Int(env) { return p }
        let stored = d.integer(forKey: "servicePort")
        return stored > 0 ? stored : 18950
    }

    private init() {
        launcherHotkey = Self.load("launcherHotkey") ?? Self.defaultLauncher
        stopHotkey = Self.load("stopHotkey") ?? Self.defaultStop
        voiceKey = d.string(forKey: "voiceKey") ?? VoiceKey.standard.rawValue
        // On unless the user turned it off: the bar opens listening, with the field ready for typing too.
        listenOnOpen = d.object(forKey: "listenOnOpen") as? Bool ?? true
        iconClick = IconClick(rawValue: d.string(forKey: "iconClick") ?? "")
        ownPointer = d.object(forKey: "ownPointer") as? Bool ?? true
        wakeWord = d.object(forKey: "wakeWord") as? Bool ?? true
        speechLanguage = d.string(forKey: "speechLanguage") ?? SpeechLanguage.automatic
        speechEngine = d.string(forKey: "speechEngine") ?? "apple"
        vocabulary = d.string(forKey: "voiceVocabulary") ?? ""
        voiceRewrite = d.object(forKey: "voiceRewrite") as? Bool ?? true
        voicePause = VoicePause.clamp(d.object(forKey: "voicePause") == nil ? VoicePause.standard : d.double(forKey: "voicePause"))
        PointMarkDefaults.migrate(d) // off by default since 2026-12-24, once
        pointShots = d.object(forKey: "pointShots") as? Bool ?? false
        pointClickMarks = d.object(forKey: "pointClickMarks") as? Bool ?? false
        pointForwardMode = d.string(forKey: "pointForwardMode") == "paste" ? "paste" : "background"
        speakReplies = d.object(forKey: "speakReplies") as? Bool ?? true // voice feedback, on unless turned off (2026-12-21)
        hideDock = d.bool(forKey: "hideDock")
        finishRaces = d.bool(forKey: "finishRaces")
        clearStage = d.object(forKey: "clearStage") as? Bool ?? true
        appLimit = d.integer(forKey: "appLimit")
        mouseSpeed = d.object(forKey: "mouseSpeed") as? Double ?? 1.0
        voiceVolume = min(1, max(0, d.object(forKey: "voiceVolume") as? Double ?? 1.0))
        onboardingDone = d.bool(forKey: "onboardingDone")
        onboardingPage = min(max(0, d.integer(forKey: "onboardingPage")), OnboardingView.pageCount - 1)
        assistant = d.string(forKey: "assistant").flatMap(Assistant.init(rawValue:)) ?? .claude
        edition = d.string(forKey: "edition").flatMap(Edition.init(rawValue:))
        showInDock = d.object(forKey: "showInDock") as? Bool ?? true
        // double(forKey:) also reads a launch argument (`-hudScale 0.7`), which arrives as a string.
        hudScale = HUDScale.clamp(d.object(forKey: "hudScale") == nil ? 1 : d.double(forKey: "hudScale"))
        resultsAtBar = d.object(forKey: "resultsAtBar") as? Bool ?? true
        for old in ["orbPlaces", "orbPlacesByHome", "orbOwn", "orbPin"] { UserDefaults.standard.removeObject(forKey: old) } // from when it moved about
        orbSide = d.string(forKey: "orbSide").flatMap { ["left", "right"].contains($0) ? $0 : nil } ?? "centre"
        blob = d.object(forKey: "blob") == nil ? true : d.bool(forKey: "blob") // also reads a launch argument (-blob NO)
        barLocked = d.bool(forKey: "barLocked")
        barPlace = d.string(forKey: "barPlace").flatMap { ["middle", "own"].contains($0) ? $0 : nil } ?? "top"
        messageSeconds = OutputExpiry.clamp(d.object(forKey: "messageSeconds") == nil ? OutputExpiry.standard : d.integer(forKey: "messageSeconds"))
    }

    /// Regular apps get a Dock tile; accessory apps live in the menu bar only.
    func applyDockPolicy() {
        // macOS puts another app in front when an app leaves the Dock: the settings, in which this was just switched, went behind Safari, and every
        // click after it landed there (29 Dec 2026). So the window that was in use comes back in front.
        let inUse = NSApp.isActive ? NSApp.keyWindow : nil
        NSApp.setActivationPolicy(showInDock ? .regular : .accessory)
        guard let inUse else { return }
        for wait in [0.0, 0.15, 0.5] {
            DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
                guard inUse.isVisible, !NSApp.isActive || !inUse.isKeyWindow else { return }
                NSApp.activate(ignoringOtherApps: true)
                inUse.makeKeyAndOrderFront(nil)
            }
        }
    }

    func restoreDefaultShortcuts() {
        launcherHotkey = Self.defaultLauncher
        stopHotkey = Self.defaultStop
        voiceKey = VoiceKey.standard.rawValue
    }

    private func hotkeysDidChange() { NotificationCenter.default.post(name: Self.hotkeysChanged, object: nil) }

    private func save(_ combo: KeyCombo, _ key: String) {
        d.set(try? JSONEncoder().encode(combo), forKey: key)
    }

    private static func load(_ key: String) -> KeyCombo? {
        guard let data = UserDefaults.standard.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(KeyCombo.self, from: data)
    }
}

/// A click on the app's icon: start voice input, or open the bar for typing.
enum IconClick: String {
    case voice, type
}

/// A global hotkey: a virtual key code plus Carbon modifier flags.
struct KeyCombo: Codable, Equatable {
    var keyCode: UInt32
    var modifiers: UInt32

    var display: String {
        var s = ""
        if modifiers & UInt32(controlKey) != 0 { s += "⌃" }
        if modifiers & UInt32(optionKey) != 0 { s += "⌥" }
        if modifiers & UInt32(shiftKey) != 0 { s += "⇧" }
        if modifiers & UInt32(cmdKey) != 0 { s += "⌘" }
        return s + Self.keyName(keyCode)
    }

    static func keyName(_ code: UInt32) -> String {
        switch Int(code) {
        case kVK_Space: return "Space"
        case kVK_Escape: return "Esc"
        case kVK_Return: return "↩"
        case kVK_Tab: return "⇥"
        case kVK_Delete: return "⌫"
        default: break
        }
        let names: [Int: String] = [
            kVK_ANSI_A: "A", kVK_ANSI_B: "B", kVK_ANSI_C: "C", kVK_ANSI_D: "D", kVK_ANSI_E: "E", kVK_ANSI_F: "F",
            kVK_ANSI_G: "G", kVK_ANSI_H: "H", kVK_ANSI_I: "I", kVK_ANSI_J: "J", kVK_ANSI_K: "K", kVK_ANSI_L: "L",
            kVK_ANSI_M: "M", kVK_ANSI_N: "N", kVK_ANSI_O: "O", kVK_ANSI_P: "P", kVK_ANSI_Q: "Q", kVK_ANSI_R: "R",
            kVK_ANSI_S: "S", kVK_ANSI_T: "T", kVK_ANSI_U: "U", kVK_ANSI_V: "V", kVK_ANSI_W: "W", kVK_ANSI_X: "X",
            kVK_ANSI_Y: "Y", kVK_ANSI_Z: "Z", kVK_ANSI_0: "0", kVK_ANSI_1: "1", kVK_ANSI_2: "2", kVK_ANSI_3: "3",
            kVK_ANSI_4: "4", kVK_ANSI_5: "5", kVK_ANSI_6: "6", kVK_ANSI_7: "7", kVK_ANSI_8: "8", kVK_ANSI_9: "9",
            kVK_ANSI_Period: ".", kVK_ANSI_Comma: ",", kVK_ANSI_Slash: "/", kVK_ANSI_Semicolon: ";",
            kVK_F1: "F1", kVK_F2: "F2", kVK_F3: "F3", kVK_F4: "F4", kVK_F5: "F5", kVK_F6: "F6",
            kVK_F7: "F7", kVK_F8: "F8", kVK_F9: "F9", kVK_F10: "F10", kVK_F11: "F11", kVK_F12: "F12",
        ]
        return names[Int(code)] ?? "#\(code)"
    }
}
