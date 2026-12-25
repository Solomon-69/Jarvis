// Reads this app's signature and removes its own old privacy entries (PermissionRepair.swift decides which).
import Foundation
import Security

extension PermissionRepair {
    private static let key = "permissionRepair"
    private static let ids = ["com.solomon.macpilot", "com.solomon.macpilot.native"]
    /// Only the installed app, opened by a person: a test copy has another signature and would remove the real app's entries.
    private static let active = Bundle.main.bundlePath.hasPrefix("/Applications/") && !QuietHarness.on
        && !["--run", "--voice", "--show", "--render-brand"].contains(where: CommandLine.arguments.contains)

    /// The rule macOS recognises this app by. It stays the same between builds signed by the same person.
    private static let signature: String? = {
        var code: SecCode?, file: SecStaticCode?, rule: SecRequirement?, text: CFString?
        guard SecCodeCopySelf([], &code) == errSecSuccess, let code,
              SecCodeCopyStaticCode(code, [], &file) == errSecSuccess, let file,
              SecCodeCopyDesignatedRequirement(file, [], &rule) == errSecSuccess, let rule,
              SecRequirementCopyString(rule, [], &text) == errSecSuccess else { return nil }
        return text as String?
    }()

    private static var stored: PermissionRepair {
        get {
            let d = UserDefaults.standard.dictionary(forKey: key) as? [String: [String: String]] ?? [:]
            return PermissionRepair(worked: d["worked"] ?? [:], repaired: d["repaired"] ?? [:])
        }
        set { UserDefaults.standard.set(["worked": newValue.worked, "repaired": newValue.repaired], forKey: key) }
    }

    /// At launch, before the helper starts.
    @MainActor static func run(known: Bool) {
        guard active, let signature else { return }
        var state = stored
        let before = state, now = Dictionary(uniqueKeysWithValues: Permission.allCases.map { ($0.rawValue, $0.granted) })
        let stale = state.plan(signature: signature, granted: now, known: known, remembered: [Permission.apps.rawValue])
        if state != before { stored = state }
        for name in stale {
            guard let p = Permission(rawValue: name) else { continue }
            NSLog("permissions: the old entry of %@ belongs to another signature; removed", name)
            for service in p.services { for id in ids { reset(service, id) } }
            if p == .apps { AppsAccess.forget() }
        }
    }

    /// Whenever the permissions are read, so a later change of signature is noticed.
    static func note(_ granted: [Permission: Bool]) {
        guard active, let signature else { return }
        var state = stored
        for (p, on) in granted where on { state.worked[p.rawValue] = signature }
        if state != stored { stored = state }
    }

    private static func reset(_ service: String, _ id: String) {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/tccutil")
        p.arguments = ["reset", service, id]
        p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        do { try p.run(); p.waitUntilExit() } catch { NSLog("permissions: tccutil did not start: %@", "\(error)") }
    }
}

private extension Permission {
    /// The names tccutil knows them by.
    var services: [String] {
        switch self {
        case .screen: return ["ScreenCapture", "AudioCapture"]
        case .accessibility: return ["Accessibility"]
        case .microphone: return ["Microphone", "SpeechRecognition"]
        case .files: return ["SystemPolicyAllFiles"]
        case .apps: return ["AppleEvents"]
        }
    }
}
