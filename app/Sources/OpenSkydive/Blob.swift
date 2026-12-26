// The blob: Jarvis is one glass dot, there as long as the app is open. Its home is the top centre of the Mac, just under the notch, or one of the two top corners; it stays there, over buttons too, as Skydive's orb does
// where an app has something there (OrbKeeper), and stays where the user drags it (BlobDrag). At rest it is faded; while it listens or works it is solid and pulses. Only under the pointer does it open to the
// left (to the right on the left side of the screen), to the model in use and a few buttons; a click on the
// mark talks to it, right there; only typing opens the bar in the middle of the screen. AppSettings.blob off brings back the original
// layout: a bar at the top centre, RunBadge, and agent cursors.
import AppKit
import Combine
import SwiftUI

/// What the blob draws. `hovering` comes from the panel's own tracking: SwiftUI's hover needs a key window.
final class BlobState: ObservableObject {
    @Published var hovering = false
    /// It opens to the right: there is no room to its left.
    @Published var opensRight = false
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
    /// The panel's clear edge may reach under the menu bar; macOS would push the whole panel, and the orb with it, down.
    override func constrainFrameRect(_ frame: NSRect, to screen: NSScreen?) -> NSRect { frame }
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
    private var drag: BlobDrag!, label: OrbLabel!
    /// Its centre in points from the top left of the screen; nil: at home.
    private var spot: CGPoint?
    private var through: DispatchWorkItem?

    /// The dot, and the panel it opens inside.
    static let dot: CGFloat = 60
    static let size = NSSize(width: 460, height: 96)
    /// Gap to the screen's right edge and to the menu bar: the command bar's own margin, so the bar opens in place.
    static let inset: CGFloat = 14
    /// From the menu bar down to the orb: a hair, as Skydive has it.
    static let under: CGFloat = 4
    /// Where an answer begins, below the orb's centre: under the orb and the pill that stood there during the task.
    var answerTop: NSPoint { NSPoint(x: centre.x, y: centre.y - (Self.dot / 2 + OrbLabel.gap + OrbLabel.height + 6) * CGFloat(settings.hudScale)) }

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
            return NSRect(x: self.state.opensRight ? Self.inset * s - 4 : host.bounds.width - Self.inset * s - w, y: top - 4, width: w + 4, height: h + 8)
        }
        panel.contentView = host
        // @Published sinks run before the property changes; sync reads the new value a turn later.
        settings.$blob.removeDuplicates().sink { [weak self] _ in Task { @MainActor in self?.sync() } }.store(in: &subs)
        settings.$onboardingDone.removeDuplicates().sink { [weak self] _ in Task { @MainActor in self?.sync() } }.store(in: &subs)
        settings.$hudScale.removeDuplicates().sink { [weak self] _ in Task { @MainActor in self?.place() } }.store(in: &subs)
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.spot = nil; self?.place() }
        }
        settings.$orbSide.dropFirst().removeDuplicates().sink { [weak self] _ in Task { @MainActor in self?.goHome() } }.store(in: &subs)
        label = OrbLabel(model: model, work: work, state: state, settings: settings) { [weak self] in (self?.centre ?? .zero, settings.hudScale * Self.dot / 2) }
        drag = BlobDrag(panel, radius: { settings.hudScale * Self.dot / 2 }, centre: { [weak self] in self?.centre ?? .zero }, move: { [weak self] in
            guard let self else { return }
            self.hover(false, now: true)
            self.spot = self.flipped($0)
            self.place()
        }, drop: { [weak self] in self?.dropped() })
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
    var centre: NSPoint { flipped(spot ?? home) }

    /// Between points from the top left of the screen and AppKit's from the bottom left: the same sum both ways.
    private func flipped(_ p: CGPoint) -> CGPoint {
        let f = Self.screen.frame
        return CGPoint(x: p.x, y: f.maxY - p.y)
    }

    private var home: CGPoint { homes[settings.orbSide] ?? homes["centre"] ?? .zero }

    /// The three places it rests at, all just under the menu bar: below the notch, and the two corners.
    private var homes: [String: CGPoint] {
        let s = CGFloat(settings.hudScale), f = Self.screen.frame, vf = Self.screen.visibleFrame, d = (Self.inset + Self.dot / 2) * s
        let y = f.maxY - vf.maxY + (Self.under + Self.dot / 2) * s
        return ["centre": CGPoint(x: f.width / 2, y: y), "left": CGPoint(x: vf.minX - f.minX + d, y: y), "right": CGPoint(x: vf.maxX - f.minX - d, y: y)]
    }

    /// Dragged and let go: it goes to the nearest of its three places, and that is its home from now on.
    private func dropped() {
        let p = spot ?? home, near = homes.min { hypot($0.value.x - p.x, $0.value.y - p.y) < hypot($1.value.x - p.x, $1.value.y - p.y) }
        if let near, near.key != settings.orbSide { settings.orbSide = near.key } else { goHome() }
    }
    private func goHome() { move(to: home); spot = nil }

    /// Short and smooth, or at once with Reduce Motion.
    private func move(to p: CGPoint) {
        spot = p
        guard panel.isVisible, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { return place() }
        let f = frame()
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.38
            ctx.timingFunction = CAMediaTimingFunction(controlPoints: 0.3, 0, 0.1, 1)
            panel.animator().setFrame(f, display: true)
        }
        label.place()
    }

    /// The agent is about to act at `p` (from the top left of the screen): its click goes to the app, not to the orb above it.
    func letThrough(_ p: CGPoint) {
        let c = spot ?? home
        label.letThrough(flipped(p))
        guard hypot(p.x - c.x, p.y - c.y) < Self.dot * settings.hudScale else { return }
        through?.cancel()
        panel.ignoresMouseEvents = true
        solidAgain(from: nil)
    }

    /// The orb takes the mouse again once the pointer has left the place of that click: resting there, it would open the orb over the button just pressed.
    private func solidAgain(from rest: CGPoint?) {
        let look = DispatchWorkItem { [weak self] in
            guard let self else { return }
            let now = NSEvent.mouseLocation
            guard let rest, hypot(now.x - rest.x, now.y - rest.y) > 4 || !self.panel.frame.contains(now) else { return self.solidAgain(from: rest ?? now) }
            self.panel.ignoresMouseEvents = false
        }
        through = look
        DispatchQueue.main.asyncAfter(deadline: .now() + (rest == nil ? 0.7 : 0.25), execute: look)
    }

    /// The screen with the menu bar: the blob stays on it.
    static var screen: NSScreen { NSScreen.screens.first ?? NSScreen.main! }

    private func place() {
        contentScale.set(settings.hudScale)
        let f = frame()
        if panel.frame != f { panel.setFrame(f, display: true) }
        label?.place()
    }

    /// The panel round the orb's place, on the side with room for it to open.
    private func frame() -> NSRect {
        let s = CGFloat(settings.hudScale), c = centre, d = (Self.inset + Self.dot / 2) * s
        let size = NSSize(width: (Self.size.width * s).rounded(), height: (Self.size.height * s).rounded())
        let right = c.x + d - size.width < Self.screen.frame.minX
        if state.opensRight != right { state.opensRight = right }
        return NSRect(x: (right ? c.x - d : c.x + d - size.width).rounded(), y: (c.y + d - size.height).rounded(), width: size.width, height: size.height)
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
