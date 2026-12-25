// The three macOS approvals Jarvis needs, their live status and how to ask for each.
import AppKit
import AVFoundation
import ApplicationServices
import Speech

enum Permission: String, CaseIterable, Identifiable {
    case screen, accessibility, microphone, files, apps
    var id: String { rawValue }

    var title: String {
        switch self {
        case .screen: return String(ui: "Screen Recording")
        case .accessibility: return String(ui: "Accessibility")
        case .microphone: return String(ui: "Microphone")
        case .files: return String(ui: "All your files")
        case .apps: return String(ui: "Inside your apps")
        }
    }

    var detail: String {
        switch self {
        case .screen: return String(ui: "Sees the window it is working in.")
        // macOS 27.3 moved the switch into a list of that name.
        case .accessibility:
            if #available(macOS 27.3, *) { return String(ui: "Clicks, types and reads what is on the screen. In the list: System & App Protection Override.") }
            return String(ui: "Clicks, types and reads what is on the screen.")
        case .microphone: return String(ui: "Hears you. Speech becomes text on this Mac.")
        case .files: return String(ui: "Finds and opens anything. In the list: Full Disk Access.")
        case .apps: return String(ui: "Notes, Mail and the rest. Press Allow for each one.")
        }
    }

    var symbol: String {
        switch self {
        case .screen: return "rectangle.dashed.badge.record"
        case .accessibility: return "hand.point.up.left.and.text"
        case .microphone: return "mic"
        case .files: return "externaldrive"
        case .apps: return "square.grid.2x2"
        }
    }

    var settingsURL: URL {
        let anchor: String
        switch self {
        case .screen: anchor = "Privacy_ScreenCapture"
        case .accessibility: anchor = "Privacy_Accessibility"
        case .microphone: anchor = "Privacy_Microphone"
        case .files: anchor = "Privacy_AllFiles"
        case .apps: anchor = "Privacy_Automation"
        }
        return URL(string: "x-apple.systempreferences:com.apple.preference.security?\(anchor)")!
    }

    var granted: Bool {
        switch self {
        case .screen: return CGPreflightScreenCaptureAccess()
        case .accessibility: return AXIsProcessTrusted()
        case .microphone: return AVCaptureDevice.authorizationStatus(for: .audio) == .authorized
        case .files: return FilesAccess.granted
        case .apps: return AppsAccess.granted
        }
    }

    /// Whether a privacy list takes an app dropped on it. macOS 27.3 sends every one back (PermissionFlow issue 14, and the
    /// founder's recording of 2026-12-25), so there Jarvis has macOS put it in the list and the person only switches it on.
    static var listTakesDrops: Bool {
        if #available(macOS 27.3, *) { return false }
        return true
    }

    /// Opens the permission's System Settings list and docks the helper panel on it. Before 27.3 it does without
    /// CGRequestScreenCaptureAccess / AXIsProcessTrustedWithOptions(prompt: true), whose alerts stay behind System Settings
    /// after Quit & Reopen; from 27.3 they are how an app gets into the list.
    @MainActor
    func request() {
        switch self {
        case .screen:
            if !CGPreflightScreenCaptureAccess() { if !Self.listTakesDrops { _ = CGRequestScreenCaptureAccess() }; openSettings(); DragHelper.shared.present(for: self) }
        case .accessibility:
            if !AXIsProcessTrusted() { if !Self.listTakesDrops { _ = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary) }; openSettings(); DragHelper.shared.present(for: self) }
        case .microphone:
            switch AVCaptureDevice.authorizationStatus(for: .audio) {
            case .notDetermined: AVCaptureDevice.requestAccess(for: .audio) { _ in }
            default: openSettings()
            }
        case .files:
            if !FilesAccess.granted { openSettings(); DragHelper.shared.present(for: self) }
        case .apps:
            AppsAccess.askAll { openSettings() }
        }
    }

    func openSettings() { NSWorkspace.shared.open(settingsURL) }
}

enum Permissions {
    /// Voice input and the wake word may listen, without asking.
    static var voiceGranted: Bool { AVCaptureDevice.authorizationStatus(for: .audio) == .authorized && SFSpeechRecognizer.authorizationStatus() == .authorized }
    static var allGranted: Bool { Permission.allCases.allSatisfy(\.granted) }
    /// Screen Recording and Accessibility are needed for core work; Microphone is optional until voice is used.
    static var requiredGranted: Bool { Permission.screen.granted && Permission.accessibility.granted }
}

/// Polls the grants once a second so the onboarding cards update as soon as macOS changes them.
@MainActor
final class PermissionStatus: ObservableObject {
    @Published var granted: [Permission: Bool] = [:]
    nonisolated(unsafe) private var timer: Timer?
    /// A picture of the page as a new Mac shows it (--quiet --none-granted).
    private static let pictureOfNone = QuietHarness.on && CommandLine.arguments.contains("--none-granted")

    init() {
        refresh()
    }

    deinit {
        timer?.invalidate()
    }

    func start() {
        refresh()
        guard timer == nil else { return }
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.refresh() }
        }
    }

    func stop() {
        timer?.invalidate()
        timer = nil
    }

    func refresh() {
        let now = Dictionary(uniqueKeysWithValues: Permission.allCases.map { ($0, $0.granted && !Self.pictureOfNone) })
        if (granted[.screen] == false && now[.screen] == true)
            || (granted[.accessibility] == false && now[.accessibility] == true) {
            // A helper started before a grant (or by an older LaunchServices launch) restarts to pick it up.
            ServiceSupervisor.stopNestedHelper()
        }
        if now != granted { granted = now; PermissionRepair.note(now) }
    }

    var allGranted: Bool { Permission.allCases.allSatisfy { granted[$0] == true } }
    var requiredGranted: Bool { granted[.screen] == true && granted[.accessibility] == true }
}
