// A question that belongs to a window hangs on that window. As a window of its own it could lie out of sight behind others, and until it was
// answered not one line or switch of Settings took a click (29 Dec 2026: 0 of 66).
import AppKit

extension NSAlert {
    /// Asks on the Settings window while that is open, else on its own. `then` hears whether the first button was pressed.
    @MainActor
    func ask(_ then: @escaping (Bool) -> Void) {
        let window = NSApp.windows.first { $0.isVisible && !($0 is NSPanel) && $0.styleMask.contains(.titled) && $0.attachedSheet == nil && $0.isKeyWindow }
        guard let window else { return then(runModal() == .alertFirstButtonReturn) }
        beginSheetModal(for: window) { answer in MainActor.assumeIsolated { then(answer == .alertFirstButtonReturn) } }
    }
}
