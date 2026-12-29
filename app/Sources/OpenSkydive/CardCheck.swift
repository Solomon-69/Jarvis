// `--check-cards <dir>`: the answer box as it is really drawn, for 1 to 12 lines, with and without the arrow, with a text that grows while it shows, light and dark: the space
// between box and words above and below, read from the picture and not from the layout (Solomon, 29 Dec 2026: four lines in a box as high as three).
// Capital letters only, so that the ink begins at the cap line and ends on the baseline. The real panel is used, outside of the screen. Exit 1 when one differs by more than a point.
import AppKit

@MainActor
enum CardCheck {
    static func run(to dir: URL) async -> Bool {
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let model = HUDModel(supervisor: ServiceSupervisor(), settings: .shared)
        model.eventsTask?.cancel() // the real service's answers stay out of it
        let float = OutputFloat(model: model, settings: .shared) { NSRect(x: 0, y: 900, width: 400, height: 40) }
        float.answerTop = { NSPoint(x: 400, y: 700) }
        float.outside = true
        var good = true, n = 0
        func look(_ name: String, _ lines: Int?) {
            n += 1
            guard let v = float.shown, let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { good = false; print("no card: \(name)"); return }
            v.cacheDisplay(in: v.bounds, to: rep)
            try? rep.representation(using: .png, properties: [:])?.write(to: dir.appendingPathComponent("\(name).png"))
            guard let m = measure(rep, scale: CGFloat(rep.pixelsWide) / v.bounds.width) else { good = false; print("NOT SEEN \(name)"); return }
            let ok = abs(m.above - m.below) <= 1.01 && m.above >= 14 && (lines == nil || m.lines == lines)
            if !ok { good = false }
            print(ok ? "ok " : "BAD", name, "above \(m.above), below \(m.below), left \(m.left), right \(m.right), \(m.lines) lines\(lines.map { " of \($0)" } ?? "")")
        }
        let quick = CommandLine.arguments.contains("--quick")
        for look1 in quick ? [] : [NSAppearance.Name.aqua, .darkAqua] {
            NSApp.appearance = NSAppearance(named: look1); let tone = look1 == .aqua ? "light" : "dark"
            for running in [false, true] { for lines in [1, 2, 3, 4, 5, 12] {
                let text = Array(repeating: "HHHHHH HHHHH HHHHHH HHHH", count: lines).joined(separator: "\n")
                model.aside = nil; model.phase = .idle; try? await Task.sleep(for: .milliseconds(80))
                if running { model.phase = .running; model.activity = "H"; try? await Task.sleep(for: .milliseconds(60)); model.aside = text } else { model.activity = text; model.phase = .finished(true) }
                try? await Task.sleep(for: .seconds(1.9)); look("\(tone)-\(running ? "arrow" : "plain")-\(lines)", lines)
            } }
        }
        // The width decides where lines break: words that fill the line, so that the arrow makes one more of them; and a text that grows while it shows.
        for running in [false, true] { for words in stride(from: 6, through: 26, by: 4) {
            let text = Array(repeating: "HHHHHHH", count: words).joined(separator: " ")
            if running { model.phase = .running; model.aside = text } else { model.aside = nil; model.phase = .finished(true); model.activity = text }
            try? await Task.sleep(for: .seconds(1.8)); look("grows-\(running ? "arrow" : "plain")-\(words)", nil)
        } }
        // Two answers one after the other that take equally many lines, the second counted wrong without the arrow: nothing changed in height, so its box kept the wrong one.
        for words in [[8, 9], [12, 13], [16, 17], [20, 21]] { for (i, k) in (words + words).enumerated() {
            model.phase = .running; model.aside = Array(repeating: "HHHHHHH", count: k).joined(separator: " ") + (i > 1 ? " HH" : "")
            try? await Task.sleep(for: .seconds(1.8)); look("again-\(i)-\(k)", nil)
        } }
        if CommandLine.arguments.contains("--times") {
            // Ten answers of different lengths: each gone within half a second of its time; with the pointer on it, none.
            var pointer = NSPoint(x: -1, y: -1); float.expiry.pointer = { pointer }
            for words in [1, 3, 8, 10, 14, 18, 24, 32, 44, 60] {
                let text = Array(repeating: "word", count: words).joined(separator: " "), due = OutputExpiry.reading(text)
                model.aside = nil; model.phase = .idle; try? await Task.sleep(for: .milliseconds(400)); model.activity = text; model.phase = .finished(true)
                try? await Task.sleep(for: .milliseconds(50)); let from = Date()
                while Date().timeIntervalSince(from) < due + 3, model.phase != .idle { try? await Task.sleep(for: .milliseconds(20)) }
                let took = Date().timeIntervalSince(from), ok = abs(took - due) <= 0.6; if !ok { good = false }
                print(ok ? "ok " : "BAD", "\(words) words: gone after \(String(format: "%.1f", took)) s, due \(String(format: "%.1f", due))")
            }
            model.activity = "Done."; model.phase = .finished(true); try? await Task.sleep(for: .milliseconds(300))
            pointer = NSPoint(x: float.panelFrame.midX, y: float.panelFrame.midY); try? await Task.sleep(for: .seconds(6))
            let stays = model.phase != .idle; if !stays { good = false }
            print(stays ? "ok " : "BAD", "stays with the pointer on it"); pointer = NSPoint(x: -1, y: -1)
        }
        print("\(n) boxes looked at, \(good ? "all even" : "NOT all even")")
        return good
    }

    private static func measure(_ rep: NSBitmapImageRep, scale: CGFloat) -> (above: CGFloat, below: CGFloat, left: CGFloat, right: CGFloat, lines: Int)? {
        let w = rep.pixelsWide, h = rep.pixelsHigh, half = w / 2
        var box: (Int, Int)?, ink: [Int] = [], minX = w, maxX = 0, boxL = w, boxR = 0
        for y in 0..<h {
            var solid = 0, white = 0
            for x in 0..<w {
                guard let c = rep.colorAt(x: x, y: y) else { continue }
                if c.alphaComponent > 0.6 { solid += 1; boxL = min(boxL, x); boxR = max(boxR, x) }
                if c.alphaComponent > 0.6, c.brightnessComponent > 0.55 { if x < w - Int(60 * scale) || x < half { white += 1; minX = min(minX, x); maxX = max(maxX, x) } }
            }
            if solid > w / 6 { box = (box?.0 ?? y, y) }
            if white > 3 { ink.append(y) }
        }
        guard let box, let first = ink.first, let last = ink.last else { return nil }
        let lines = 1 + zip(ink, ink.dropFirst()).filter { $1 - $0 > Int(3 * scale) }.count
        let r = { (v: Int) in (CGFloat(v) / scale * 10).rounded() / 10 }
        return (r(first - box.0), r(box.1 - last), r(minX - boxL), r(boxR - maxX), lines)
    }
}
