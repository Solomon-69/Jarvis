import CoreGraphics

@main struct Checks {
    static func main() {
        var bad = 0
        func check(_ what: String, _ ok: Bool) { if !ok { print("FAILED: \(what)"); bad += 1 } }
        check("four are 146 wide", PodRow.wide(4) == 146)
        check("five at rest, three at work", PodRow.wide(PodRow.atRest) == 182 && PodRow.wide(PodRow.atWork) == 110)
        for (count, half) in [(3, 55), (4, 73), (5, 91)] as [(Int, CGFloat)] {
        for s in [0.8, 1.0, 1.35] as [CGFloat] {
            for (w, h) in [(2 * half, 38), (2 * half + 64, 54)] as [(CGFloat, CGFloat)] { // with a line of trouble under the buttons
                let pill = CGRect(x: 500, y: 800, width: w * s, height: h * s), top = pill.maxY - 19 * s
                for n in 0..<count {
                    let c = CGPoint(x: pill.midX + (-half + 4 + 15 + 36 * CGFloat(n)) * s, y: top)
                    check("middle of \(n) at \(s)", PodRow.button(at: c, pill: pill, count: count, scale: s) == n)
                    check("edge of \(n) at \(s)", PodRow.button(at: CGPoint(x: c.x + 14 * s, y: c.y), pill: pill, count: count, scale: s) == n)
                    check("beside \(n) at \(s)", PodRow.button(at: CGPoint(x: c.x + 18 * s, y: c.y), pill: pill, count: count, scale: s) == nil)
                }
                check("under the pill", PodRow.button(at: CGPoint(x: pill.midX, y: pill.minY - 3), pill: pill, count: count, scale: s) == nil)
            }
        }
        }
        check("no pill", PodRow.button(at: .zero, pill: .zero, count: 5, scale: 1) == nil)
        print(bad == 0 ? "all checks passed" : "\(bad) failed")
    }
}
