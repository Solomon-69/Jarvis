// "Send this?", "Delete this?", "Buy this?": before Jarvis does something that reaches other people, is gone afterwards or costs money, it
// asks here, and does it once after a yes (the service waits: src/rules/ask.js). What it says was read by the code from the window, not
// written by the AI. Only a hand can answer: an event that a program posted carries that program's number, hardware carries 0, and
// pressing through accessibility does nothing. The card never takes the keyboard.
import AppKit
import SwiftUI

struct AskQuestion: Equatable {
    var id: String, rule: String, app: String, window: String, detail: String, button: String

    init?(_ o: [String: Any]) {
        guard let id = o["id"] as? String else { return nil }
        func s(_ k: String) -> String { (o[k] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
        let named = NSWorkspace.shared.urlForApplication(withBundleIdentifier: s("app")).map { FileManager.default.displayName(atPath: $0.path).replacingOccurrences(of: ".app", with: "") }
        (self.id, rule, app, window, detail, button) = (id, s("rule"), named ?? s("app"), s("window"), s("detail"), s("button"))
    }

    var title: String {
        switch rule {
        case "send": return String(ui: "Send this?")
        case "destroy": return String(ui: "Delete this for good?")
        case "delete": return String(ui: "Delete this?")
        case "pay": return String(ui: "Buy this?")
        case "replace": return String(ui: "Replace the file that is there?")
        case "install": return String(ui: "Install this?")
        case "security": return String(ui: "Change this setting?")
        default: return String(ui: "Say yes to this?")
        }
    }

    /// The very button Jarvis would press.
    var yes: String { button.isEmpty ? String(ui: "Yes") : button }
    /// Where: "Mail · New Message".
    var place: String { [app, window == app ? "" : window].filter { !$0.isEmpty }.joined(separator: " · ") }
}

@MainActor
final class AskCard {
    static let shared = AskCard()
    /// Shared with the service this app starts, new each time: only its answers count.
    static let key = UUID().uuidString + UUID().uuidString
    var send: (_ id: String, _ ok: Bool) -> Void = { _, _ in }
    private var panel: NSPanel?
    private(set) var question: AskQuestion?

    /// A moment later: a service that has just been joined tells its last events again, a settled question among them.
    func show(_ q: AskQuestion) {
        question = q
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
            if self?.question == q { self?.open(q) }
        }
    }

    private func open(_ q: AskQuestion) {
        let view = AskView(q: q) { [weak self] ok in self?.answered(q.id, ok) }
        let host = NSHostingView(rootView: view.environment(\.colorScheme, .dark))
        host.layoutSubtreeIfNeeded()
        let size = host.fittingSize
        let p = panel ?? NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = .statusBar
        p.backgroundColor = .clear
        p.isOpaque = false
        p.hasShadow = true
        p.hidesOnDeactivate = false
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient]
        p.contentView = host
        panel = p
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(NSEvent.mouseLocation) }) ?? NSScreen.main else { return }
        let at = screen.visibleFrame
        p.setFrame(NSRect(x: at.maxX - size.width - 14, y: at.maxY - size.height - 74, width: size.width, height: size.height), display: true)
        p.alphaValue = 0
        p.orderFrontRegardless()
        NSAnimationContext.runAnimationGroup { $0.duration = 0.18; p.animator().alphaValue = 1 }
    }

    func end(_ id: String) {
        guard question?.id == id else { return }
        question = nil
        panel?.orderOut(nil)
    }

    private func answered(_ id: String, _ ok: Bool) {
        guard question?.id == id else { return }
        end(id)
        send(id, ok)
    }

    /// Hardware, not a program: see Hands.swift.
    nonisolated static func byHand(_ e: NSEvent) -> Bool { e.cgEvent.map { $0.getIntegerValueField(.eventSourceUnixProcessID) == 0 } ?? false }
}

private struct AskView: View {
    let q: AskQuestion
    let answer: (Bool) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(q.title).font(.system(size: 15, weight: .semibold))
            VStack(alignment: .leading, spacing: 3) {
                if !q.place.isEmpty { Text(verbatim: q.place).font(.system(size: 12.5, weight: .medium)).lineLimit(2) }
                if !q.detail.isEmpty { Text(verbatim: q.detail).font(.system(size: 12)).foregroundStyle(.white.opacity(0.66)).lineLimit(6) }
            }
            HStack(spacing: 8) {
                HandButton(title: String(ui: "No"), strong: false) { answer(false) }
                HandButton(title: q.yes, strong: true) { answer(true) }
            }
            .frame(height: 32)
        }
        .foregroundStyle(.white)
        .padding(16)
        .frame(width: 300, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.black.opacity(0.94)))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(.white.opacity(0.12)))
    }
}

/// A button that only answers to a hand.
private struct HandButton: NSViewRepresentable {
    let title: String, strong: Bool, action: () -> Void
    func makeNSView(context: Context) -> HandButtonView { HandButtonView(title: title, strong: strong, action: action) }
    func updateNSView(_ v: HandButtonView, context: Context) {}
}

final class HandButtonView: NSView {
    private let action: () -> Void, strong: Bool, label: NSTextField
    private var down = false { didSet { paint() } }
    private var over = false { didSet { paint() } }

    init(title: String, strong: Bool, action: @escaping () -> Void) {
        (self.action, self.strong, label) = (action, strong, NSTextField(labelWithString: title))
        super.init(frame: .zero)
        wantsLayer = true
        layer?.cornerRadius = 10
        layer?.cornerCurve = .continuous
        label.font = .systemFont(ofSize: 13, weight: .semibold)
        label.textColor = .white
        label.alignment = .center
        label.lineBreakMode = .byTruncatingTail
        label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        NSLayoutConstraint.activate([label.centerYAnchor.constraint(equalTo: centerYAnchor), label.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 8),
                                     label.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8)])
        label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
        setAccessibilityLabel(title)
        paint()
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    private func paint() {
        let base = strong ? NSColor(srgbRed: 0.16, green: 0.47, blue: 0.98, alpha: 1) : NSColor(white: 1, alpha: 0.14)
        layer?.backgroundColor = (down ? base.blended(withFraction: 0.25, of: .black) : over ? base.blended(withFraction: 0.12, of: .white) : base)?.cgColor
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseEntered(with event: NSEvent) { over = true }
    override func mouseExited(with event: NSEvent) { over = false; down = false }
    override func mouseDown(with event: NSEvent) { down = AskCard.byHand(event) }
    override func mouseUp(with event: NSEvent) {
        let pressed = down
        down = false
        if pressed, AskCard.byHand(event), bounds.contains(convert(event.locationInWindow, from: nil)) { action() }
    }
    override func accessibilityPerformPress() -> Bool { false }
}
