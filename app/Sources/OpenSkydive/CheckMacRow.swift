// Settings › Service › "Check this Mac": one press, about two minutes, and a page of numbers that says where the seconds go on this Mac
// (src/telemetry/check-mac.js). The app itself measures only how evenly it draws. The page can be copied, or found in iCloud Drive › Jarvis.
import AppKit
import SwiftUI

/// Counts the pictures the screen really gets from this app for a moment.
@MainActor
private final class DrawingMeter: NSObject {
    private var times: [CFTimeInterval] = []
    @objc private func tick(_ link: CADisplayLink) { times.append(CACurrentMediaTime()) }

    func measure(_ seconds: Double) async -> [String: Double]? {
        guard let link = NSScreen.main?.displayLink(target: self, selector: #selector(tick(_:))) else { return nil }
        link.add(to: .main, forMode: .common)
        try? await Task.sleep(for: .seconds(seconds))
        link.invalidate()
        guard times.count > 2, let first = times.first, let last = times.last, last > first else { return nil }
        let worst = zip(times.dropFirst(), times).map { $0 - $1 }.max() ?? 0
        return ["fps": Double(times.count - 1) / (last - first), "worst": worst * 1000]
    }
}

@MainActor
final class CheckMac: ObservableObject {
    static let shared = CheckMac()
    struct State: Decodable, Equatable { var running = false; var step = 0; var of = 0; var file: String?; var text: String?; var error: String? }
    @Published private(set) var state = State()
    @Published private(set) var lost = false
    private var task: Task<Void, Never>?

    func begin(_ base: URL) {
        guard !state.running else { return }
        state = State(running: true, step: 0, of: 14)
        lost = false
        task = Task {
            let drawing = await DrawingMeter().measure(2)
            await self.call(base, "POST", drawing.map { ["drawing": $0] } ?? [:])
            while self.state.running, !Task.isCancelled {
                try? await Task.sleep(for: .seconds(0.5))
                await self.call(base, "GET", nil)
            }
        }
    }

    func stop(_ base: URL) {
        task?.cancel()
        Task { await call(base, "DELETE", nil); state = State() }
    }

    private func call(_ base: URL, _ method: String, _ body: [String: Any]?) async {
        var req = URLRequest(url: base.appendingPathComponent("check-mac"), timeoutInterval: 10)
        req.httpMethod = method
        req.httpBody = body.flatMap { try? JSONSerialization.data(withJSONObject: $0) }
        do {
            let (data, _) = try await URLSession.shared.data(for: req)
            state = try JSONDecoder().decode(State.self, from: data)
        } catch where !Task.isCancelled {
            (lost, state) = (true, State())
        } catch {}
    }
}

struct CheckMacRow: View {
    @ObservedObject private var check = CheckMac.shared
    let base: URL
    @State private var copied = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                SettingLabel("Check this Mac", "Shows where the seconds go: memory, internet, hearing, screen and AI. About two minutes, with ten small requests. Leave the Mac alone meanwhile. No private text is in the page.")
                Spacer()
                Button(check.state.running ? String(ui: "Stop") : String(ui: "Start the check")) { check.state.running ? check.stop(base) : check.begin(base) }
            }
            if check.state.running { ProgressView(value: Double(check.state.step), total: Double(max(check.state.of, 1))) }
            if let line = problem { Text(verbatim: line).font(.callout).foregroundStyle(.orange) }
            if let text = check.state.text {
                ScrollView([.vertical, .horizontal]) { Text(verbatim: text).font(.system(size: 10.5, design: .monospaced)).textSelection(.enabled).padding(10) }
                    .frame(height: 190).background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color.primary.opacity(0.06)))
                HStack {
                    Button(copied ? String(ui: "Copied") : String(ui: "Copy the page")) {
                        NSPasteboard.general.clearContents()
                        copied = NSPasteboard.general.setString(text, forType: .string)
                    }
                    if let file = check.state.file { Button(String(ui: "Show in Finder")) { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: file)]) } }
                }
            }
        }
        .animation(.snappy(duration: 0.25), value: check.state)
        .onChange(of: check.state.text) { copied = false }
    }

    private var problem: String? {
        if check.lost { return String(ui: "Jarvis's service does not answer. Press Restart service, then try again.") }
        switch check.state.error {
        case nil: return nil
        case "busy": return String(ui: "Jarvis is at work. Try again when it has finished.")
        case "stopped": return String(ui: "Stopped.")
        default: return String(ui: "The check did not finish.")
        }
    }
}
