// "Hey Jarvis" opens a conversation: the bar comes up in the middle of the screen with the words as they are heard, and steps
// aside once the task starts. Listening goes on, so the user can add to the task or ask for the next one, until nobody
// has gone on for a while (HUDModel.patience), or "thanks", or Esc twice.
import AppKit
import Combine

extension HUDController {
    func watchWakeWord() {
        wake.busy = { [weak model] in model?.isListening ?? false }
        wake.onWake = { [weak self] in self?.called(at: $0) }
        model.onConversationEnded = { [weak self] in
            guard let self, self.isVisible, !self.model.isBusy, !self.panel.isKeyWindow else { return }
            self.hide()
        }
        // @Published sinks run before the property changes, so they pass the new value on.
        settings.$wakeWord.combineLatest(settings.$onboardingDone).map { $0 && $1 }.removeDuplicates().sink { [weak self] on in
            Task { @MainActor in self?.wake.set(on && (!QuietHarness.on || Microphone.scripted != nil)) }
        }.store(in: &wakeSubs)
        watchEscape()
    }

    private func called(at: Date) {
        SpeechOutput.shared.stop()
        // A task goes on: the bar stays away, and what is said now joins it.
        if model.phase != .running, !isVisible { show(takeKey: false) }
        model.startVoice(continuous: true, calledAt: at)
    }

    /// Esc twice within a second stops the task and the listening, whatever app is in front.
    private func watchEscape() {
        guard !QuietHarness.on else { return }
        var last = Date.distantPast
        escapes = NSEvent.addGlobalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard event.keyCode == 53, !event.isARepeat else { return }
            let now = Date()
            defer { last = now }
            guard now.timeIntervalSince(last) < 1 else { return }
            MainActor.assumeIsolated {
                guard let self, self.model.isBusy else { return }
                self.model.stopRunAndVoice()
                self.model.onConversationEnded?()
            }
        }
    }
}
