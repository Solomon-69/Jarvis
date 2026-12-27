import CoreGraphics

@main struct Checks {
    static func main() {
        var bad = 0
        func check(_ what: String, _ ok: Bool) { if !ok { print("FAILED: \(what)"); bad += 1 } }
        check("146 wide", PodRow.wide == 146)
        for s in [0.8, 1.0, 1.35] as [CGFloat] {
            for (w, h) in [(146, 38), (210, 54)] as [(CGFloat, CGFloat)] { // with a line of trouble under the buttons
                let pill = CGRect(x: 500, y: 800, width: w * s, height: h * s), top = pill.maxY - 19 * s
                for n in 0..<4 {
                    let c = CGPoint(x: pill.midX + (-73 + 4 + 15 + 36 * CGFloat(n)) * s, y: top)
                    check("middle of \(n) at \(s)", PodRow.button(at: c, pill: pill, scale: s) == n)
                    check("edge of \(n) at \(s)", PodRow.button(at: CGPoint(x: c.x + 14 * s, y: c.y), pill: pill, scale: s) == n)
                    check("beside \(n) at \(s)", PodRow.button(at: CGPoint(x: c.x + 18 * s, y: c.y), pill: pill, scale: s) == nil)
                }
                check("under the pill", PodRow.button(at: CGPoint(x: pill.midX, y: pill.minY - 3), pill: pill, scale: s) == nil)
            }
        }
        check("no pill", PodRow.button(at: .zero, pill: .zero, scale: 1) == nil)
        print(bad == 0 ? "all checks passed" : "\(bad) failed")
    }
}
