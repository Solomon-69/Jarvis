import CoreGraphics

@main enum Checks {
    static func main() {
        let shown = CGRect(x: 0, y: 33, width: 1470, height: 830), smaller = CGRect(x: 0, y: 33, width: 1470, height: 835), hidden = CGRect(x: 0, y: 33, width: 1470, height: 923)
        func is_(_ name: String, _ got: CGRect?, _ want: CGRect?) { print(got == want ? "right  \(name)" : "WRONG  \(name): \(String(describing: got)) instead of \(String(describing: want))") }
        let r = { (x: Double, y: Double, w: Double, h: Double) in CGRect(x: x, y: y, width: w, height: h) }
        // Measured by the user on 26 Dec 2026: two ended at 948 and one at 868, the Dock began at 863.
        is_("85 points behind the Dock", WindowLayout.above(r(65, 128, 1397, 820), area: shown), r(65, 128, 1397, 735))
        is_("the narrow one", WindowLayout.above(r(65, 128, 649, 820), area: shown), r(65, 128, 649, 735))
        is_("5 points too low", WindowLayout.above(r(480, 33, 480, 835), area: shown), r(480, 33, 480, 830))
        is_("one that ends above it stays", WindowLayout.above(r(8, 39, 1454, 820), area: shown), nil)
        is_("low on the screen: moved up, not made tiny", WindowLayout.above(r(100, 700, 500, 400), area: shown), r(100, 543, 500, 320))
        is_("taller than the screen", WindowLayout.above(r(0, 0, 500, 950), area: shown), r(0, 33, 500, 830))
        is_("the Dock comes back", WindowLayout.follow(r(0, 33, 1470, 923), was: hidden, area: shown), r(0, 33, 1470, 830))
        is_("the Dock hides", WindowLayout.follow(r(735, 33, 735, 830), was: shown, area: hidden), r(735, 33, 735, 923))
        is_("the Dock grows by five points", WindowLayout.follow(r(480, 33, 480, 835), was: smaller, area: shown), r(480, 33, 480, 830))
        is_("the Dock goes to the left side", WindowLayout.follow(r(0, 33, 1470, 830), was: shown, area: r(80, 33, 1390, 923)), r(80, 33, 1390, 923))
        is_("nothing changed", WindowLayout.follow(r(0, 33, 735, 830), was: shown, area: shown), nil)
    }
}
