// The hand that draws: takes the strokes layer by layer from the planner, chooses tool, colour and width as they change, and looks after each
// colour whether every stroke is there. It tells the planner how many strokes still fit in the time, so a slower Mac draws a simpler picture.
import AppKit
import Painter

final class Hand {
    struct Limits { var seconds = 104.0, strokes = 8000, layers = 10, colours = 72 }
    private let board: Board, subject: Subject, corner: CGPoint, limits: Limits
    private let lock = NSCondition()
    private var waiting: [[PainterStroke]] = [], planned = false, ended = false, paused = false
    /// How much slower a stroke gets with each one that is added.
    private static let slowing = 0.00016
    private var marks: [(Int, Double)] = []
    private(set) var drawn = 0, lost = 0, colours = 0
    private var began = Date(), rested = 0.0, sent = 0
    private var fill = "", line = "transparent", opacity: UInt8 = 100, width: UInt8 = 255
    private(set) var result: [UInt8]
    var first: () -> Void = {}

    init(board: Board, subject: Subject, corner: CGPoint, limits: Limits) {
        self.board = board
        self.subject = subject
        self.corner = corner
        self.limits = limits
        result = [UInt8](repeating: 255, count: subject.rgb.count)
    }

    func stop() { lock.withLock { ended = true; lock.broadcast() } }
    func pause(_ on: Bool) { lock.withLock { paused = on; lock.broadcast() } }
    private var over: Bool { lock.withLock { ended } }

    /// Draws the whole picture; false when it was stopped.
    func draw() -> Bool {
        began = Date()
        Thread.detachNewThread { [self] in plan() }
        while let layer = next() {
            var i = 0
            while i < layer.count {
                let j = layer[i...].firstIndex { $0.ink != layer[i].ink } ?? layer.count
                guard ink(Array(layer[i..<j])) else { return false }
                i = j
            }
        }
        return !over
    }

    private func plan() {
        let me = Unmanaged.passUnretained(self).toOpaque()
        subject.rgb.withUnsafeBufferPointer { rgb in subject.focus.withUnsafeBufferPointer { focus in subject.last.withUnsafeBufferPointer { last in result.withUnsafeMutableBufferPointer { out in
            painter_plan(rgb.baseAddress, focus.baseAddress, last.contains { $0 > 0 } ? last.baseAddress : nil, Int32(subject.width), Int32(subject.height), Int32(limits.strokes), Int32(limits.layers), Int32(limits.colours), { me, strokes, n in
                Unmanaged<Hand>.fromOpaque(me!).takeUnretainedValue().take(Array(UnsafeBufferPointer(start: strokes, count: Int(n))))
            }, me, out.baseAddress)
        } } } }
        lock.withLock { planned = true; lock.broadcast() }
    }

    /// A new layer from the planner. Waits until the hand is nearly through with the ones before, so that the answer comes from its real pace.
    private func take(_ strokes: [PainterStroke]) -> Int32 {
        lock.lock()
        defer { lock.unlock() }
        waiting.append(strokes)
        sent += strokes.count
        lock.broadcast()
        while !ended, waiting.count > 1 { lock.wait() }
        if ended { return -1 }
        // The board takes a stroke more slowly the more there are on it, so what counts is the pace of the last ones, and that it gets slower still.
        let now = Date().timeIntervalSince(began) - rested
        marks.append((drawn, now))
        guard drawn > 300, let old = marks.last(where: { drawn - $0.0 >= 250 }) else { return Int32(limits.strokes) }
        let pace = (now - old.1) / Double(drawn - old.0), left = max(0, limits.seconds - now)
        var more = left / pace
        for _ in 0..<6 { more = left / (pace * (1 + Self.slowing * more)) }
        return Int32(min(Double(limits.strokes), max(Double(sent), Double(drawn) + more)))
    }

    private func next() -> [PainterStroke]? {
        lock.lock()
        defer { lock.unlock() }
        while waiting.isEmpty, !planned, !ended { lock.wait() }
        if ended || waiting.isEmpty { return nil }
        defer { lock.broadcast() }
        return waiting.removeFirst()
    }

    private func at(_ x: Float, _ y: Float) -> CGPoint { CGPoint(x: corner.x + CGFloat(x), y: corner.y + CGFloat(y)) }

    /// All strokes of one colour.
    private func ink(_ strokes: [PainterStroke]) -> Bool {
        let s = strokes[0], pen = s.kind == 108, code = String(format: "#%06x", s.rgb)
        DispatchQueue.main.async { [board] in board.arrow.goal = self.at(s.x0, s.y0) } // on its way there while the colour changes
        board.choose(pen ? .freedraw : s.kind == 114 ? .rectangle : .ellipse)
        if pen { if line != code { board.colour(code, line: true); line = code; colours += 1 } } else {
            if line != "transparent" { board.colour("transparent", line: true); line = "transparent" }
            if fill != code { board.colour(code, line: false); fill = code; colours += 1 }
        }
        if opacity != s.opacity { board.opacity(Int(s.opacity)); opacity = s.opacity }
        let before = board.strokesThere
        for s in strokes {
            guard ready() else { return false }
            board.choose(pen ? .freedraw : s.kind == 114 ? .rectangle : .ellipse)
            put(s)
            if drawn == 0 { board.uncover(); first() }
            lock.withLock { drawn += 1 }
        }
        if board.strokesThere != before + strokes.count { mend(strokes, before) }
        return true
    }

    private func put(_ s: PainterStroke, slow: TimeInterval = 0) {
        let a = at(s.x0, s.y0), b = at(s.x1, s.y1), far = hypot(b.x - a.x, b.y - a.y)
        if s.kind == 108 { // two points of the pen come out half as long as they were drawn
            if width != s.wide { board.width(Int(s.wide)); width = s.wide }
            board.stroke([a, b], ends: CGPoint(x: 2 * b.x - a.x, y: 2 * b.y - a.y), slow: slow)
            return
        }
        // Large areas are pulled open where people can follow it, small ones in one go.
        let steps = drawn == 0 ? 1 : min(8, Int(far / 90)) + 1
        board.stroke((0...steps).map { let t = CGFloat($0) / CGFloat(steps); return CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t) }, slow: max(slow, steps > 1 ? 0.007 : 0))
    }

    /// Looks which strokes of this colour did not arrive, and draws those again, more slowly.
    private func mend(_ strokes: [PainterStroke], _ before: Int) {
        for _ in 0..<2 {
            board.taken()
            let there = board.newest(max(1, board.strokesThere - before))
            let gone = strokes.filter { s in let p = s.kind == 108 ? at(s.x0, s.y0) : at(min(s.x0, s.x1), min(s.y0, s.y1)); return !there.contains { abs($0.x - p.x) < 1.6 && abs($0.y - p.y) < 1.6 } }
            if gone.isEmpty { return }
            lost += gone.count
            for s in gone { board.choose(s.kind == 108 ? .freedraw : s.kind == 114 ? .rectangle : .ellipse); put(s, slow: 0.004) }
        }
    }

    /// False when the drawing is to end; waits while it is paused.
    private func ready() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        let from = Date()
        while paused, !ended { lock.wait() }
        rested += Date().timeIntervalSince(from)
        return !ended
    }
}
