// The Settings sidebar's panes: title, header text, tile colours and the words the sidebar search matches.
import SwiftUI

enum SettingsPane: String, CaseIterable, Identifiable, Hashable {
    case general, shortcuts, rules, voice, skills, model, agents, service, permissions, browsers
    var id: String { rawValue }

    /// Sidebar groups by meaning, one shade of sky each, separated by a gap as in System Settings: what you set most comes first.
    static let groups: [[SettingsPane]] = [[.general, .rules, .shortcuts], [.voice, .model, .skills], [.permissions, .browsers], [.agents, .service]]

    /// `--settings-tab <pane>` picks the first pane (for scripted screenshots); unknown names open General.
    static var initial: SettingsPane {
        guard let i = CommandLine.arguments.firstIndex(of: "--settings-tab"), i + 1 < CommandLine.arguments.count
        else { return .general }
        return SettingsPane(rawValue: CommandLine.arguments[i + 1]) ?? .general
    }

    /// `--settings-search <text>` starts with that search typed (for scripted screenshots).
    static var initialQuery: String {
        guard let i = CommandLine.arguments.firstIndex(of: "--settings-search"), i + 1 < CommandLine.arguments.count
        else { return "" }
        return CommandLine.arguments[i + 1]
    }

    /// `--settings-sheet <id>` opens that card's setup sheet on the first pane: an agent id on Connected Agents
    /// (AgentCatalog), a provider name on Model (ModelPreset), or "relay" for the Add a relay sheet. For scripted screenshots.
    static var initialSheet: String? {
        guard let i = CommandLine.arguments.firstIndex(of: "--settings-sheet"), i + 1 < CommandLine.arguments.count
        else { return nil }
        return CommandLine.arguments[i + 1]
    }

    var title: String {
        switch self {
        case .general: return String(ui: "General")
        case .shortcuts: return String(ui: "Shortcuts")
        case .rules: return String(ui: "Rules")
        case .voice: return String(ui: "Voice")
        case .skills: return String(ui: "Skills")
        case .model: return String(ui: "Model")
        case .agents: return String(ui: "Connected Agents")
        case .service: return String(ui: "Service")
        case .permissions: return String(ui: "Permissions")
        case .browsers: return String(ui: "Browsers")
        }
    }

    /// One sentence under the page header.
    var summary: String {
        switch self {
        case .general: return String(ui: "How Jarvis appears on your Mac and how it behaves while it controls apps.")
        case .shortcuts: return String(ui: "The keys that open the command bar, start voice input and stop a running task.")
        case .rules: return String(ui: "What you asked Jarvis to keep to, in every task. It stays after an update and a restart.")
        case .voice: return String(ui: "Voice models to download and use, your vocabulary and how what you say is cleaned up.")
        case .skills: return String(ui: "Step-by-step guides the agent follows when your words name a task: your own and the built-in ones.")
        case .model: return String(ui: "The models that see the screen and plan each step, how the agent decides, and what it remembers.")
        case .agents: return String(ui: "Connect DeepSeek Harness, WorkBuddy, Doubao and other agents to Jarvis, and see which ones have called it.")
        case .service: return String(ui: "The part of Jarvis that does the work, and how it is doing.")
        case .permissions: return String(ui: "The macOS approvals Jarvis needs to see and control apps for you.")
        case .browsers: return String(ui: "Jarvis can click and type in your browsers. Turn one off to keep Jarvis out of it.")
        }
    }

    /// Extra words the sidebar search matches, so a setting is found by what it is called inside its page.
    var keywords: [String] {
        switch self {
        case .general: return ["language", "interface", "dock", "menu bar", "focus", "mouse", "speed", "pointer", "app switcher"]
        case .shortcuts: return ["hotkey", "keyboard", "key", "control", "fn", "stop", "command bar", "esc"]
        case .rules: return ["rule", "remember", "memory", "always", "never", "wish", "规则", "規則", "记住", "記住"]
        case .voice: return ["speech", "microphone", "listen", "dictation", "language", "apple",
                             "vocabulary", "rewrite", "local", "offline", "model", "download", "sherpa", "本地", "模型", "下载"]
        case .skills: return ["skill", "playbook", "trigger", "guide", "技能", "剧本", "触发词"]
        case .model: return ["provider", "vision", "planner", "decider", "claude", "api key", "base url", "speed",
                             "instructions", "memory", "coordinates", "stream", "relay", "geek", "ollama", "local", "中转站", "极客版", "本地模型"]
        case .agents: return ["mcp", "client", "calls", "reload", "connected", "connect", "deepseek", "workbuddy", "doubao", "cindy",
                                "opencode", "claude code", "codex", "连接", "接入", "豆包"]
        case .service: return ["status", "endpoint", "port", "version", "log", "restart", "health"]
        case .permissions: return ["privacy", "screen recording", "accessibility", "microphone", "approval", "grant"]
        case .browsers: return ["browser", "safari", "chrome", "edge", "arc", "firefox", "web", "浏览器", "瀏覽器", "网页"]
        }
    }

    func matches(_ query: String) -> Bool {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty || title.lowercased().contains(q) || keywords.contains { $0.contains(q) }
    }

    /// The tile's colours, top then bottom. One family, the logo's colour (BrandTheme): each group of panes is one step deeper than the one above it.
    var tint: (top: Color, bottom: Color) {
        if BrandTheme.shared.guest == .codex { return (Self.hex(0x55555C), Self.hex(0x1E1E22)) }
        if BrandTheme.shared.isClaude {
            switch self {
            case .general, .rules, .shortcuts: return (Self.hex(0xC9B1A6), Self.hex(0xA3857A))
            case .voice, .model, .skills: return (Self.hex(0xF6AE92), Self.hex(0xE07F5C))
            case .permissions, .browsers: return (Self.hex(0xE88A68), Self.hex(0xCF6440))
            case .agents, .service: return (Self.hex(0xD9704B), Self.hex(0xB04A28))
            }
        }
        switch self {
        case .general, .rules, .shortcuts: return (Self.hex(0x7C8CB8), Self.hex(0x4E5E8E))
        case .voice, .model, .skills: return (Self.hex(0x5B82E8), Self.hex(0x3560D8))
        case .permissions, .browsers: return (Self.hex(0x3C68DC), Self.hex(0x2149B8))
        case .agents, .service: return (Self.hex(0x2F55C4), Self.hex(0x17348C))
        }
    }

    static func hex(_ v: UInt32) -> Color {
        Color(.sRGB, red: Double(v >> 16 & 0xff) / 255, green: Double(v >> 8 & 0xff) / 255, blue: Double(v & 0xff) / 255)
    }
}
