// "Hey Jarvis" opens a conversation without opening anything on the screen: the mark in the corner pulses while it listens and works
// (AppSettings.blob; without it the bar comes up). Listening goes on, so the user can add to the task or ask for the next one, until
// nobody has gone on for a while (HUDModel.patience), or "thanks", or Esc twice.
import AppKit
import Combine

extension HUDController {
    func watchWakeWord() {
        wake.busy = { [weak model] in model?.isListening ?? false }
        wake.onWake = { [weak self] in self?.called(at: $0) }
        wake.onLock = { [weak model] in if model?.isListening == true { model?.endVoice(send: false) } }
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
        // What is said during a task joins it.
        if !settings.blob, model.phase != .running, !isVisible { show(takeKey: false) }
        model.startVoice(continuous: true, calledAt: at)
    }

    /// The mark, the blob's Talk button and a tap of the voice key: starts listening, or ends it and sends what was heard.
    func toggleVoice() {
        model.isListening ? model.toggleListening() : startVoice()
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
