// The output card's own floating panel. While the run goes on only RunBadge shows, at the top; its result
// (finished, failed or queued) then appears where the user looks: under the command bar, or with the bar away
// under RunBadge's mark and capsule (Skydive's reply under its listening capsule; founder 2026-12-21). With
// AppSettings.resultsAtBar off it appears where the run acted instead: just under the agent's last cursor, on
// any screen; with no step on screen, under the bar. A card the user drags stays where it was put. Transparent pixels around the card pass clicks to the app below.
import AppKit
import Combine
import SwiftUI

/// Takes key only once the user clicks it (to select and copy the transcript): ordered front by a run, a
/// key panel would take typing from the app the user or the agent is typing in.
private final class OutputPanel: NSPanel {
    var allowsKey = false
    /// A press that travels a few points drags the card; one in the transcript's scroll view selects its text.
    private var dragPress = WindowDragPress(keep: [NSText.self, NSTextField.self, NSScrollView.self])
    override var canBecomeKey: Bool { allowsKey }
    /// A key nothing here has a use for: the Mac would answer it with its alert sound.
    override func noResponder(for event: Selector) {}
    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown, !isKeyWindow { allowsKey = true; makeKey() }
        if let event = dragPress.filter(event, in: self) { super.sendEvent(event) }
    }
    override var canBecomeMain: Bool { false }
    /// Hanging on the orb, its clear edge reaches under the menu bar.
    override func constrainFrameRect(_ frame: NSRect, to screen: NSScreen?) -> NSRect { HangPlace.answer.orbX == nil ? super.constrainFrameRect(frame, to: screen) : frame }
}

@MainActor
final class OutputFloat {
    private let model: HUDModel
    private let settings: AppSettings
    /// The factor the panel was last sized for; the content draws at it (ScaledContent).
    private let contentScale: PanelScale
    private let panel: OutputPanel
    /// The command bar's frame, or where it opens while it is away (HUDController): a result with no step
    /// on screen appears under it.
    private let barFrame: () -> NSRect
    /// Whether the command bar is on screen; with it away the card goes under RunBadge (HUDController sets it).
    var barVisible: () -> Bool = { false }
    /// Right below the orb and its pill (Blob.answerTop).
    var answerTop: (() -> NSPoint)?
    /// For CardCheck: the panel stands outside of the screen, and what it draws can be read.
    var outside = false
    var panelFrame: NSRect { panel.frame }
    var shown: NSView? { panel.isVisible ? panel.contentView : nil }
    private var subs = Set<AnyCancellable>()
    /// Where the bar's run last acted (AppKit coordinates), from its steps; cleared by each new run.
    private var lastTip: NSPoint?
    /// On the orb the card grows out of it (OrbHang.swift).
    private let growth = AnswerOut()
    /// Set once the user drags the card: it stays there until the output goes.
    private var pinned = false
    /// Moves before this time are the app's own placements (and their animation), not a user drag.
    private var quietUntil = Date.distantPast
    /// The closed card's height as SwiftUI laid it out, for that text; the estimate stands in until it comes.
    private var measured: (text: String, height: CGFloat)?
    /// Fades a finished result out after AppSettings.messageSeconds (issue #41).
    private(set) lazy var expiry = OutputExpiry(model: model, settings: settings, panel: panel,
                                           margin: { [unowned self] in self.scaled(Self.margin) }, back: { [unowned self] in self.growth.out = $0 })

    /// Room around the card for the glass edge; also the gap left between the bar and a card under it.
    static let margin: CGFloat = 14
    /// Beside a game: this far under the usual place, below the name of the map.
    static let beside: CGFloat = 70
    /// The agent cursor's glyph reaches this far below its pointer tip (CursorCompanion: 64 pt, tip at 9).
    static let underTip: CGFloat = 60
    /// Clearance above the tip when the card has no room below it.
    static let overTip: CGFloat = 18

    init(model: HUDModel, settings: AppSettings, barFrame: @escaping () -> NSRect) {
        self.model = model
        self.settings = settings
        contentScale = PanelScale(settings.hudScale)
        self.barFrame = barFrame
        panel = OutputPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView],
                            backing: .buffered, defer: false)
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.isMovableByWindowBackground = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient]
        let growth = growth
        let view = ScaledContent(scale: contentScale) {
            OutputCard(model: model, settings: settings, onClosedHeight: { [weak self] text, height in
                // After this layout pass: resizing the panel inside it would lay the card out again at once.
                DispatchQueue.main.async { self?.measuredClosed(text, height) }
            })
                .padding(Self.margin)
                // Glass pixels are drawn by the compositor and would pass clicks through: this fill keeps the
                // card clickable. It covers the card only, so the space beside a short line or under a short transcript stays click-through.
                .background(Color.black.opacity(0.01))
                .modifier(AnswerOutOfOrb(state: growth))
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: settings.blob ? .top : .topLeading)
        }
        panel.contentView = NSHostingView(rootView: LocalizedRoot { view })
        panel.setContentSize(size())

        NotificationCenter.default.addObserver(forName: NSWindow.didMoveNotification, object: panel, queue: .main) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.panel.isVisible, Date() >= self.quietUntil else { return }
                self.pinned = true
                HangPlace.answer.orbX = nil
            }
        }
        // @Published sinks run before the property changes, so they pass the new value on.
        model.$phase.removeDuplicates().sink { [weak self] phase in
            // It goes before its words do, or an empty card shows for a frame; it comes once they are there.
            if phase == .idle || phase == .running {
                MainActor.assumeIsolated {
                    if phase == .running { self?.lastTip = nil }
                    self?.vanish()
                }
            } else {
                Task { @MainActor in if self?.model.phase == phase { self?.appear() } }
            }
        }.store(in: &subs)
        // A reply shown again (ReplyRecall): the card comes back, or stays with a fresh countdown.
        model.$recalled.dropFirst().sink { [weak self] _ in
            Task { @MainActor in self?.recalledShown() }
        }.store(in: &subs)
        model.$outputOpen.removeDuplicates().sink { [weak self] open in
            Task { @MainActor in self?.resize(open: open) }
        }.store(in: &subs)
        // A question answered while a task runs: the card comes for it, stays for the next one, and goes once it was read.
        model.$aside.removeDuplicates().sink { [weak self] text in
            Task { @MainActor in
                guard let self, self.model.aside == text else { return }
                guard let text else { if self.model.phase == .running || self.model.phase == .idle { self.vanish() }; return }
                self.resize(text: text)
                self.recalledShown()
            }
        }.store(in: &subs)
        // A longer or shorter result wraps onto more or fewer lines: the closed card grows or shrinks downward.
        model.$activity.removeDuplicates().sink { [weak self] text in
            Task { @MainActor in if self?.model.aside == nil { self?.resize(text: text) } }
        }.store(in: &subs)
        settings.$hudScale.removeDuplicates().sink { [weak self] s in
            Task { @MainActor in self?.resize(scale: s) }
        }.store(in: &subs)
    }

    /// A step of the bar's run at `point` (top-left main-screen points, as the service reports it): the result
    /// will appear under the agent's cursor there; a card already up moves there unless the user put it somewhere.
    func follow(point: CGPoint) {
        let tip = NSPoint(x: point.x, y: (NSScreen.screens.first?.frame.height ?? 0) - point.y)
        lastTip = tip
        guard panel.isVisible, !pinned, !atBar else { return }
        let f = frame(near: tip, size: panel.frame.size)
        guard abs(f.minX - panel.frame.minX) > 4 || abs(f.maxY - panel.frame.maxY) > 4 else { return }
        quietUntil = Date().addingTimeInterval(0.6)
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.32
            ctx.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            panel.animator().setFrame(f, display: true)
        }
    }

    /// With the orb on, answers always come right under it.
    private var atBar: Bool { settings.resultsAtBar || settings.blob }

    private func appear() {
        guard !panel.isVisible else { return }
        pinned = false
        let size = size(open: false)
        contentScale.set(settings.hudScale)
        let f: NSRect
        if let tip = lastTip, !atBar {
            f = frame(near: tip, size: size)
        } else {
            f = barSlot(size)
        }
        quietUntil = Date().addingTimeInterval(0.3)
        panel.setFrame(outside ? f.offsetBy(dx: -9000, dy: 0) : f, display: true)
        panel.orderFrontRegardless()
        DispatchQueue.main.async { [weak self] in if self?.panel.isVisible == true { self?.growth.out = true } } // drawn once inside the orb, then out of it
        CheckLog.note("card \(model.words)")
        expiry.arm()
    }

    /// Under the bar, or with the bar away under RunBadge's mark and capsule, which hang from the bar's top edge.
    /// The bar's panel already keeps a margin under its last row; the card's own margin is the gap.
    private func barSlot(_ size: NSSize) -> NSRect {
        // With the orb: always centred under it, the same place in every app (Skydive's black pill under its label).
        if model.aside != nil, model.asideBeside, settings.blob, let s = Blob.screen.visibleFrame as NSRect?, let top = answerTop?() {
            HangPlace.answer.orbX = nil
            return NSRect(x: s.minX + scaled(6) - (size.width - (OutputCard.hung + 2 * Self.margin) * CGFloat(settings.hudScale)) / 2, y: top.y - scaled(Self.beside) - size.height, width: size.width, height: size.height)
        }
        if settings.blob, !barVisible(), let top = answerTop?() {
            return HangPlace.answer.frame(size, orb: top, top: top, scale: CGFloat(settings.hudScale), screen: Blob.screen.frame)
        }
        HangPlace.answer.orbX = nil
        let bar = barFrame()
        let under = barVisible() ? bar.minY : bar.maxY - scaled(RunBadge.reach)
        return clamped(NSRect(x: bar.midX - size.width / 2, y: under - size.height + scaled(Self.margin),
                              width: size.width, height: size.height), near: NSPoint(x: bar.midX, y: under))
    }

    /// The bar opened or closed: a card placed at the bar moves under it, or back under RunBadge, so the two never
    /// overlap. A card the user dragged, or one next to where the run acted, stays.
    func barChanged() {
        guard panel.isVisible, !pinned, atBar || lastTip == nil else { return }
        let f = barSlot(panel.frame.size)
        guard abs(f.minX - panel.frame.minX) > 2 || abs(f.minY - panel.frame.minY) > 2 else { return }
        quietUntil = Date().addingTimeInterval(0.6)
        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = GrowsOutOfOrb.time + 0.06 // together with the pill that goes back into the orb
            ctx.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            panel.animator().setFrame(f, display: true)
        }
    }

    private func recalledShown() {
        guard panel.isVisible else { return appear() }
        CheckLog.note("card \(model.words)") // another answer in the same card
        panel.alphaValue = 1
        growth.out = true
        expiry.arm()
    }

    private func vanish() {
        if panel.isVisible { CheckLog.note("card gone") }
        panel.orderOut(nil)
        growth.out = false
        expiry.disarm()
        panel.allowsKey = false
        pinned = false
    }

    /// The card's frame under the pointer tip, its left edge at the tip; above the tip when there is no room below.
    private func frame(near tip: NSPoint, size: NSSize) -> NSRect {
        let m = scaled(Self.margin)
        var f = NSRect(x: tip.x - m - scaled(8), y: tip.y - scaled(Self.underTip) + m - size.height,
                       width: size.width, height: size.height)
        if let vf = screen(at: tip)?.visibleFrame, f.minY < vf.minY {
            f.origin.y = tip.y + scaled(Self.overTip) - m
        }
        return clamped(f, near: tip)
    }

    /// `f` moved fully onto the screen that holds `p`.
    private func clamped(_ f: NSRect, near p: NSPoint) -> NSRect {
        guard let vf = screen(at: p)?.visibleFrame else { return f }
        var r = f
        r.origin.x = min(max(r.minX, vf.minX), vf.maxX - r.width)
        r.origin.y = min(max(r.minY, vf.minY), vf.maxY - r.height)
        return r
    }

    private func screen(at p: NSPoint) -> NSScreen? {
        NSScreen.screens.first { $0.frame.contains(p) } ?? NSScreen.main
    }

    /// Opening the transcript grows the card downward (upward when the screen ends first); the top stays put.
    private func resize(open: Bool? = nil, scale: Double? = nil, text: String? = nil) {
        let size = size(open: open, scale: scale, text: text)
        contentScale.set(scale ?? settings.hudScale)
        var f = panel.frame
        guard abs(f.height - size.height) > 0.5 || abs(f.width - size.width) > 0.5 else { return }
        f.origin.y = f.maxY - size.height
        f.size = size
        quietUntil = Date().addingTimeInterval(0.3)
        panel.setFrame(panel.isVisible && HangPlace.answer.orbX == nil ? clamped(f, near: NSPoint(x: f.midX, y: f.maxY)) : f, display: true)
    }

    /// The closed card is as tall as its wrapped text; open, a one-row header with the transcript and its
    /// bottom inset under it.
    private func size(open: Bool? = nil, scale: Double? = nil, text: String? = nil) -> NSSize {
        let s = CGFloat(scale ?? settings.hudScale)
        let card = (open ?? model.outputOpen) ? Pill.height + OutputCard.transcriptHeight + Pill.inset
            : closedHeight(text ?? model.words)
        let h = card + 2 * Self.margin
        return NSSize(width: ((Pill.width + 2 * Self.margin) * s).rounded(), height: (h * s).rounded())
    }

    private func measuredClosed(_ text: String, _ height: CGFloat) {
        guard measured?.text != text || abs((measured?.height ?? 0) - height) > 0.5 else { return }
        measured = (text, height)
        if !model.outputOpen, text == model.words { resize() }
    }

    private func closedHeight(_ text: String) -> CGFloat {
        if let m = measured, m.text == text { return m.height }
        return OutputCard.closedHeight(text)
    }

    private func scaled(_ v: CGFloat) -> CGFloat { v * CGFloat(settings.hudScale) }
}
