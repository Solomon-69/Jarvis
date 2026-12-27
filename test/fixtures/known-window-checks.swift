import CoreGraphics

@main struct Checks {
    static func main() {
        func say(_ ok: Bool, _ what: String) { print(ok ? "right" : "WRONG", what) }
        let page = KnownWindow(id: 1, frame: CGRect(x: 0, y: 33, width: 1470, height: 822)), menu = KnownWindow(id: 2, frame: CGRect(x: 600, y: 300, width: 200, height: 300))
        let other = KnownWindow(id: 3, frame: CGRect(x: 0, y: 33, width: 1470, height: 822)), at = CGPoint(x: 700, y: 400), beside = CGPoint(x: 100, y: 400)
        say(!KnownWindow.covered(at, window: 1, by: [page]), "nothing lies over the window")
        say(KnownWindow.covered(at, window: 1, by: [menu, page]), "a small box of the app lies over the place")
        say(!KnownWindow.covered(beside, window: 1, by: [menu, page]), "the small box lies elsewhere")
        say(!KnownWindow.covered(at, window: 1, by: [page, other]), "another window of the app is behind it")
        say(KnownWindow.covered(at, window: 1, by: [other, page]), "another window of the app is in front of it")
        say(!KnownWindow.covered(at, window: 1, by: [other]), "the window is on another desktop")
        say(KnownWindow.means("safari", ["com.apple.Safari", "Safari"]) && KnownWindow.means("com.apple.Maps", ["com.apple.Maps", "Plans"]), "a name or a bundle id")
        say(!KnownWindow.means("Notes", ["com.apple.Safari", nil]) && !KnownWindow.means("", ["", nil]), "another app, or no name")
    }
}
