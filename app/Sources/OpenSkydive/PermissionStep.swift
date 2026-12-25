// Which step of allowing Jarvis the person is on, read from the size of the window System Settings has in front (macOS 27.3; sizes
// from the founder's Mac, 2026-12-25). Sizes need no permission, titles would. Foundation only, for test/permission-step.test.js.
import Foundation

enum PermissionStep: String, CaseIterable {
    /// Open the right page ; press + ; choose the app ; everything or only some ; the page of warnings ; Touch ID ; it is on.
    case open, add, pick, scope, review, confirm, done

    enum List { case screen, accessibility, files }

    /// The steps of each list, in the order they come.
    static func all(_ list: List) -> [PermissionStep] {
        switch list {
        case .screen: return [.add, .pick, .confirm]
        case .accessibility: return [.add, .pick, .scope, .review, .confirm]
        case .files: return [.open, .add, .pick, .scope, .review, .confirm]
        }
    }

    /// `windows` are System Settings' own, front first. The settings window itself is at least 700 wide and 500 high.
    /// The choosing window is 880 wide, wider than the settings window under it. `title` is the page, when macOS tells it.
    static func now(_ list: List, windows: [CGSize], title: String? = nil) -> PermissionStep {
        guard let front = windows.first, windows.count > 1 else { return list == .files && title.map(frontPage.contains) == true ? .open : .add }
        if (240...280).contains(front.width) { return .confirm }
        if list != .screen, (520...560).contains(front.width) { return front.height < 450 ? .scope : .review }
        return .pick
    }

    /// Privacy & Security, where macOS 27.3 leaves the link to Full Disk Access.
    private static let frontPage: Set<String> = ["Privacy & Security", "隐私与安全性", "隱私權與安全性"]
}
