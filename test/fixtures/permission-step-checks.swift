import Foundation

@main struct Checks {
    static func want(_ got: PermissionStep, _ expected: PermissionStep, _ what: String) {
        if got != expected { print("FAIL \(what): got \(got), wanted \(expected)"); exit(1) }
    }

    static func main() {
        let main = CGSize(width: 740, height: 829)
        func at(_ list: PermissionStep.List, _ w: CGFloat, _ h: CGFloat, over: [CGSize] = []) -> PermissionStep {
            PermissionStep.now(list, windows: [CGSize(width: w, height: h)] + over + [main])
        }
        want(PermissionStep.now(.accessibility, windows: [main]), .add, "only the settings window")
        want(PermissionStep.now(.accessibility, windows: []), .add, "no window")
        // As recorded on macOS 27.3.1, resizing included.
        let review = CGSize(width: 540, height: 712)
        want(at(.accessibility, 540, 338), .scope, "Choose Apps for Jarvis to Control")
        want(at(.accessibility, 540, 347), .scope, "the same, growing")
        want(at(.accessibility, 540, 682), .review, "the warnings, loading")
        want(at(.accessibility, 540, 712), .review, "the warnings")
        for (w, h) in [(263, 325), (260, 321), (253, 312)] { want(at(.accessibility, CGFloat(w), CGFloat(h), over: [review]), .confirm, "Touch ID \(w)") }
        for list in [PermissionStep.List.screen, .accessibility, .files] { want(at(list, 880, 448), .pick, "the window for choosing an app") }
        want(PermissionStep.now(.files, windows: [main], title: "Privacy & Security"), .open, "the link stops one page early")
        want(PermissionStep.now(.files, windows: [main], title: "Full Disk Access"), .add, "the right page")
        want(PermissionStep.now(.files, windows: [main]), .add, "no title")
        want(PermissionStep.now(.screen, windows: [main], title: "Privacy & Security"), .add, "only that link does it")
        want(at(.screen, 260, 321), .confirm, "Touch ID for the screen")
        want(at(.screen, 540, 440), .pick, "a file window is never the scope question for the screen")
        for list in [PermissionStep.List.screen, .accessibility, .files] {
            if PermissionStep.all(list).first != (list == .files ? .open : .add) || PermissionStep.all(list).contains(.done) { print("FAIL order"); exit(1) }
        }
        print("all checks passed")
    }
}
