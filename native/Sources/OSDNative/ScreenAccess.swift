import CoreGraphics
import Foundation

/// May this copy look at the screen? A hidden test copy never does: macOS counts every folder an app runs from as another app, and the first
/// picture one takes brings up "is requesting to bypass the system private window picker" on the screen of whoever uses the Mac (26 Dec 2026).
enum ScreenAccess {
    static let isTestCopy = ProcessInfo.processInfo.environment["JARVIS_TEST_COPY"] == "1"
    static var granted: Bool { !isTestCopy && CGPreflightScreenCaptureAccess() }
}
