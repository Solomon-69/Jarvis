// A click or key of the person ends the listening.
import AppKit

extension HUDModel {
    /// Others are talking near the Mac: the listening ends, and the name begins it again. What was asked goes on.
    func overheard() {
        guard isListening, voice.continuous else { return }
        ListeningLog.note("others are talking")
        endVoice(send: false)
        onConversationEnded?()
    }

    /// The person clicked or typed something themselves: the listening ends at once, a task goes on. Words already said are still sent. The
    /// name or the shortcut starts it again. Not for the click or key that has just started it, nor for one on Jarvis's own orb.
    func touched() {
        guard isListening, voice.continuous, Date().timeIntervalSince(voice.opened) > 0.6 else { return }
        let at = NSEvent.mouseLocation
        if NSApp.isActive || NSApp.windows.contains(where: { $0.isVisible && !$0.ignoresMouseEvents && $0.frame.contains(at) && NSEvent.pressedMouseButtons != 0 }) { return }
        ListeningLog.note("a click or key of theirs")
        endVoice(send: true)
        onConversationEnded?()
    }
}
