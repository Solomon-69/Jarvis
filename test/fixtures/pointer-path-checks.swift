// Checks for test/pointer-path.test.js: the pointer goes straight from one thing to the next.
import Foundation
import CoreGraphics

@main enum Checks {
    static func main() {
        var failed: [String] = []
        func expect(_ ok: Bool, _ what: String) { if !ok { failed.append(what) } }
        let frame = ["x": 0.0, "y": 0.0, "width": 1470.0, "height": 900.0]
        expect(PointerPath.target(of: ["action": "type", "window_frame": frame]) == nil, "typing moves nothing")
        expect(PointerPath.target(of: ["point": [10.0, 20.0], "window_frame": frame]) == CGPoint(x: 10, y: 20), "a click goes to its place")
        expect(PointerPath.target(of: ["target": ["x": 5.0, "y": 6.0]]) == CGPoint(x: 5, y: 6), "a target inside")
        let a = CGPoint(x: 100, y: 800), b = CGPoint(x: 1300, y: 60), p = PointerPath(from: a, to: b)
        var last = -1.0
        for i in 0...50 {
            let q = p.point(after: p.length * Double(i) / 50)
            expect(abs((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)) / hypot(b.x - a.x, b.y - a.y) < 0.01, "on the straight line")
            expect(Double(q.x) >= last, "never back"); last = Double(q.x)
        }
        expect(p.point(after: 9) == b && p.point(after: 0) == a, "from A to B")
        expect(p.length <= 0.1, "over before the next step")
        expect(PointerPath(from: a, to: b, speed: 0.5).length == p.length, "never slower than the work")
        print(failed.isEmpty ? "all checks passed" : failed.joined(separator: "; "))
    }
}
