// The blob: Jarvis is one glass dot in the top-right corner of the Mac (Solomon 2026-12-25), there as long as the app is
// open. At rest it is faded; while it listens or works it is solid and pulses. Only under the pointer does it open to the
// left, to the model in use and a few buttons; a click on the
// mark talks to it, right there; only typing opens the bar in the middle of the screen. AppSettings.blob off brings back the original
// layout: a bar at the top centre, RunBadge, and agent cursors.
import AppKit
import Combine
import SwiftUI

/// What the blob draws. `hovering` comes from the panel's own tracking: SwiftUI's hover needs a key window.
final class BlobState: ObservableObject {
    @Published var hovering = false
}

/// Clicks reach the buttons at once, with the panel never taking key: typing stays with the frontmost app.
private final class BlobHost<V: View>: NSHostingView<V> {
    var onHover: ((Bool) -> Void)?
    /// The part of the panel the blob fills now, in this view's coordinates.
    var shape: () -> NSRect = { .zero }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.filter { $0.owner === self && $0.options.contains(.activeAlways) }.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .mouseMoved, .activeAlways], owner: self))
    }
    override func mouseEntered(with event: NSEvent) { super.mouseEntered(with: event); note(event) }
    override func mouseMoved(with event: NSEvent) { super.mouseMoved(with: event); note(event) }
    override func mouseExited(with event: NSEvent) { super.mouseExited(with: event); onHover?(false) }
    private func note(_ event: NSEvent) { onHover?(shape().contains(convert(event.locationInWindow, from: nil))) }
}

private final class BlobPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

@MainActor
final class Blob {
    let state = BlobState()
    private let model: HUDModel
    private let settings: AppSettings
    private let contentScale: PanelScale
    private let panel: BlobPanel
    private var subs = Set<AnyCancellable>()
    private var leave: DispatchWorkItem?

    /// The dot, and the panel it opens inside.
    static let dot: CGFloat = 60
    static let size = NSSize(width: 460, height: 96)
    /// Gap to the screen's right edge and to the menu bar: the command bar's own margin, so the bar opens in place.
    static let inset: CGFloat = 14
    /// How far down the blob reaches: a result card shows under it (OutputFloat).
    static let reach: CGFloat = inset + dot

    init(model: HUDModel, work: WorkState, settings: AppSettings, supervisor: ServiceSupervisor, talk: @escaping () -> Void, type: @escaping () -> Void,
         openSettings: @escaping () -> Void) {
        self.model = model
        self.settings = settings
        contentScale = PanelScale(settings.hudScale)
        panel = BlobPanel(contentRect: NSRect(origin: .zero, size: Self.size),
                          styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView], backing: .buffered, defer: false)
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        let view = ScaledContent(scale: contentScale) {
            BlobView(model: model, work: work, supervisor: supervisor, state: state, settings: settings, talk: talk, type: type, openSettings: openSettings)
        }
        let host = BlobHost(rootView: LocalizedRoot { view })
        host.onHover = { [weak self] in self?.hover($0) }
        if QuietHarness.on, CommandLine.arguments.contains("--blob-hover") { state.hovering = true } // a picture of the open blob
        if QuietHarness.on, CommandLine.arguments.contains("--blob-coil") { // pictures of it opening and closing
            for (at, open) in [(3.0, true), (5.0, false)] { DispatchQueue.main.asyncAfter(deadline: .now() + at) { [weak self] in self?.state.hovering = open } }
        }
        host.shape = { [weak self, weak host] in
            guard let self, let host else { return .zero }
            let s = self.contentScale.value, w = (BlobView.width(model: model, supervisor: supervisor, hovering: self.state.hovering) + 8) * s, h = Self.dot * s
            let top = host.isFlipped ? Self.inset * s : host.bounds.height - Self.inset * s - h
            return NSRect(x: host.bounds.width - Self.inset * s - w, y: top - 4, width: w + 4, height: h + 8)
        }
        panel.contentView = host
        // @Published sinks run before the property changes; sync reads the new value a turn later.
        settings.$blob.removeDuplicates().sink { [weak self] _ in Task { @MainActor in self?.sync() } }.store(in: &subs)
        settings.$onboardingDone.removeDuplicates().sink { [weak self] _ in Task { @MainActor in self?.sync() } }.store(in: &subs)
        settings.$hudScale.removeDuplicates().sink { [weak self] _ in Task { @MainActor in self?.place() } }.store(in: &subs)
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.place() }
        }
    }

    /// The blob shows as long as the app is open.
    func sync() {
        guard settings.blob, settings.onboardingDone || model.isBusy else {
            hover(false, now: true)
            panel.orderOut(nil)
            return
        }
        if !panel.isVisible { place() }
        panel.orderFrontRegardless()
    }

    /// The dot's centre on the screen: the command bar flies out of it and back into it.
    var centre: NSPoint {
        let s = CGFloat(settings.hudScale), vf = Self.screen.visibleFrame
        return NSPoint(x: vf.maxX - (Self.inset + Self.dot / 2) * s, y: vf.maxY - (Self.inset + Self.dot / 2) * s)
    }

    /// The screen with the menu bar: the blob keeps one place.
    static var screen: NSScreen { NSScreen.screens.first ?? NSScreen.main! }

    private func place() {
        contentScale.set(settings.hudScale)
        let s = CGFloat(settings.hudScale), vf = Self.screen.visibleFrame
        let size = NSSize(width: (Self.size.width * s).rounded(), height: (Self.size.height * s).rounded())
        let f = NSRect(x: vf.maxX - size.width, y: vf.maxY - size.height, width: size.width, height: size.height)
        if panel.frame != f { panel.setFrame(f, display: true) }
    }

    /// Opens at once; closes a moment after the pointer leaves, so crossing its edge does not make it flutter.
    private func hover(_ inside: Bool, now: Bool = false) {
        leave?.cancel()
        leave = nil
        if inside { if !state.hovering { state.hovering = true }; return }
        guard state.hovering else { return }
        if now { state.hovering = false; return }
        let work = DispatchWorkItem { [weak self] in self?.state.hovering = false }
        leave = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.22, execute: work)
    }
}
