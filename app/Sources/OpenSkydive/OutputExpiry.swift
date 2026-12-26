// A finished or failed run's result card goes by itself (issue #41): after AppSettings.messageSeconds (20 s by
// default, 2–60 s; a recalled reply stays at least ReplyRecall.holdSeconds) it fades out and the output is dismissed, as its close button does. The pointer over the card
// pauses the countdown; once it leaves the countdown starts again from the full time. A card that asks the user
// to act (Choose, Allow), a queued instruction, an opened transcript and a card clicked into to copy text stay.
import AppKit

@MainActor
final class OutputExpiry {
    static let range = 2...60
    /// Long enough to notice a card that appeared away from where the user looked, then read two lines of it.
    static let standard = 20
    static func clamp(_ seconds: Int) -> Int { min(max(seconds, range.lowerBound), range.upperBound) }

    private let model: HUDModel
    private let settings: AppSettings
    private let panel: NSPanel
    /// The transparent room around the card inside the panel: the pointer there is not over the card.
    private let margin: () -> CGFloat
    /// Sends the card back into the orb (false), or out again.
    private let back: (Bool) -> Void
    private var timer: Timer?
    /// When the current countdown started; nil while the card is held (hovered or waiting on the user).
    private var since: Date?
    /// Bumped by each arm and disarm, so a fade that a new output interrupted does not dismiss it.
    private var generation = 0
    private static let fade: TimeInterval = 0.4

    init(model: HUDModel, settings: AppSettings, panel: NSPanel, margin: @escaping () -> CGFloat, back: @escaping (Bool) -> Void = { _ in }) {
        self.model = model
        self.settings = settings
        self.panel = panel
        self.margin = margin
        self.back = back
    }

    /// The card has just appeared: its countdown starts.
    func arm() {
        disarm()
        since = Date()
        timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tick() }
        }
    }

    /// The card went (closed, a new run, expired): no countdown, full opacity for the next one.
    func disarm() {
        generation += 1
        timer?.invalidate()
        timer = nil
        since = nil
        panel.alphaValue = 1
    }

    /// The output waits on the user and must not go by itself.
    private var held: Bool {
        switch model.phase {
        case .finished, .failed: break
        case .running where model.aside != nil: break
        default: return true // queued waits for the service; running and idle have no result card
        }
        return model.offersModel || model.offersPermissions || model.offersBrowser != nil || model.outputOpen || panel.isKeyWindow
    }

    private var hovered: Bool {
        panel.frame.insetBy(dx: margin(), dy: margin()).contains(NSEvent.mouseLocation)
    }

    private func tick() {
        guard panel.isVisible else { return disarm() }
        if held || hovered { since = nil; return }
        guard let start = since else { since = Date(); return }
        // Read each tick: a new value from Settings applies to the card already on screen.
        guard Date().timeIntervalSince(start) >= TimeInterval(seconds) else { return }
        expire()
    }

    /// The setting, or longer for a reply the user asked to see again.
    private var seconds: Int { max(settings.blob ? min(settings.messageSeconds, Self.reading(model.words)) : settings.messageSeconds, model.recall.hold) }

    /// Long enough to read the answer twice, so a short "Notes is open." does not stay in the middle of the screen.
    static func reading(_ text: String) -> Int { 3 + Int((Double(text.split(whereSeparator: \.isWhitespace).count) * 0.55).rounded(.up)) }

    private func expire() {
        timer?.invalidate()
        timer = nil
        let run = generation
        NSLog("Jarvis: result card goes after \(seconds) s")
        if settings.blob, HangPlace.answer.orbX != nil {
            back(false)
            DispatchQueue.main.asyncAfter(deadline: .now() + GrowsOutOfOrb.time + 0.05) { [weak self] in
                guard let self, self.generation == run else { return }
                self.model.dismissOutput(expired: true)
            }
            return
        }
        NSAnimationContext.runAnimationGroup({ ctx in
            ctx.duration = Self.fade
            panel.animator().alphaValue = 0
        }, completionHandler: { [weak self] in
            Task { @MainActor in
                guard let self, self.generation == run else { return }
                self.model.dismissOutput(expired: true)
            }
        })
    }
}
