// The hand that draws: takes the strokes layer by layer from the planner, chooses tool, colour and width as they change, and looks after each
// colour whether every stroke is there. It tells the planner how many strokes still fit in the time, so a slower Mac draws a simpler picture.
import AppKit
import Painter

final class Hand {
    struct Limits { var seconds = 86.0, strokes = 8000, layers = 10, colours = 72 }
    private let board: Board, corner: CGPoint, limits: Limits
    /// The manner it is painted in; nil is as in the photo.
    private let style: PainterStyle?
    /// The picture as it is to become. It may be changed while it is drawn.
    private(set) var subject: Subject
    /// What the board shows now, stroke by stroke.
    private var there: [UInt8]
    /// One picture to plan: all of it, or a part that has changed (`only`), or what was still to do after such a part.
    private struct Job { var subject: Subject, only: [UInt8]?, biggest: Float, smallest: Float, layers: Int, strokes: Int, base = 0, round = 0, styled = false, finer = false }
    private var jobs: [Job] = [], job: Job?, round = 0, size: Float = 260, whole = false, extra = 0.0
    private static let step: Float = 0.645 // from one layer's size to the next (painter.cpp: 260 to 5 in ten layers)
    private let lock = NSCondition()
    private var waiting: [[PainterStroke]] = [], planned = false, ended = false, paused = false
    /// How much slower a stroke gets with each one that is added.
    private static let slowing = 0.00016
    private var marks: [(Int, Double)] = []
    /// So many seconds more a drawing may take because of changes; beyond that the rest gets fewer strokes.
    private static let longer = 10.0
    private let pace = ProcessInfo.processInfo.environment["DRAW_PACE"] != nil
    private(set) var drawn = 0, lost = 0, colours = 0
    private var began = Date(), rested = 0.0, sent = 0
    private var fill = "", line = "transparent", opacity: UInt8 = 100, width: UInt8 = 255
    private(set) var result: [UInt8]
    var first: () -> Void = {}

    init(board: Board, subject: Subject, corner: CGPoint, limits: Limits, style: PainterStyle? = nil) {
        self.board = board
        self.subject = subject
        self.corner = corner
        self.limits = limits
        self.style = style
        result = [UInt8](repeating: 255, count: subject.rgb.count)
        there = result
        jobs = [Job(subject: subject, only: nil, biggest: 260, smallest: 5, layers: limits.layers, strokes: limits.strokes, styled: style != nil)]
    }

    /// Another picture from now on. What was still to come is dropped, the places that differ are painted over in the size the drawing has reached,
    /// then it goes on with the new picture. After the last stroke only those places are drawn, down to the finest strokes.
    func change(to new: Subject, only places: [UInt8], part: Double) {
        lock.withLock {
            let far = whole ? 5 : max(5, size), wide = Float((part * Double(new.width * new.height)).squareRoot())
            let biggest = min(260, max(far * 1.5, wide * 0.7)), layers = max(1, Int((log(far / biggest) / log(Self.step)).rounded()) + 1)
            let strokes = Int(part > 0.5 ? 700 : 100 + (whole ? 800 : 1800) * pow(part, 0.7)) * layers / max(layers, Int((log(5 / biggest) / log(Self.step)).rounded()) + 1)
            // A second change before the first is painted: both places are open.
            let open = jobs.first?.only ?? job.flatMap { $0.round == round ? $0.only : nil }, all = open.map { zip($0, places).map { max($0, $1) } } ?? places
            subject = new
            round += 1
            jobs = [Job(subject: new, only: all, biggest: biggest, smallest: far, layers: layers, strokes: max(40, strokes), round: round)]
            if style != nil { jobs.append(Job(subject: new, only: all, biggest: biggest, smallest: 5, layers: layers, strokes: styled(all), round: round, styled: true)) }
            if !whole, style != nil { jobs = [Job(subject: new, only: nil, biggest: 260, smallest: 5, layers: limits.layers, strokes: rest, round: round, styled: true)] }
            else if !whole { jobs.append(Job(subject: new, only: nil, biggest: far, smallest: 5, layers: max(1, Int((log(5 / far) / log(Self.step)).rounded()) + 1), strokes: rest, round: round)) }
            waiting = []
            sent = drawn // what was planned and is dropped does not count
            lock.broadcast()
        }
    }
    /// Two minutes are the end, also when the Mac got slower than the plan thought or something was changed: the rest of the fine strokes is left out,
    /// first the ones of the last whole layer, then the ones where people look most.
    private func late(_ j: Job, _ s: PainterStroke) -> Bool {
        guard j.only == nil, drawn > 300 else { return false }
        return Date().timeIntervalSince(began) - lock.withLock({ rested }) > limits.seconds + (Int(s.layer) > j.layers ? 31 : 24)
    }
    /// How many strokes the time that is left has room for (the lock is held). A change must not make the whole drawing long.
    private var rest: Int {
        let now = Date().timeIntervalSince(began) - rested - min(extra, Self.longer), left = max(12, limits.seconds - now)
        let old = marks.last { drawn - $0.0 >= 150 } ?? (0, 0), pace = max(0.01, (now - old.1) / Double(max(1, drawn - old.0)))
        var more = left / pace
        for _ in 0..<6 { more = left / (pace * (1 + Self.slowing * more)) }
        return min(limits.strokes, max(500, Int(more)))
    }
    /// The same picture, a place in it with finer strokes.
    func finer(_ places: [UInt8], part: Double) {
        lock.withLock {
            round += 1
            if style != nil {
                // While it is painted its marks come in any case; afterwards that place gets them once more, smaller.
                jobs = whole ? [Job(subject: subject, only: places, biggest: 12, smallest: 5, layers: 3, strokes: min(900, styled(places) * 2), round: round, styled: true, finer: true)]
                    : [Job(subject: subject, only: nil, biggest: 260, smallest: 5, layers: limits.layers, strokes: rest, round: round, styled: true)]
                waiting = []
                sent = drawn
                lock.broadcast()
                return
            }
            let left = whole ? [] : [Job(subject: subject, only: nil, biggest: max(5, size), smallest: 5, layers: max(1, Int((log(5 / max(5, size)) / log(Self.step)).rounded()) + 1), strokes: rest, round: round)]
            jobs = [Job(subject: subject, only: places, biggest: 12, smallest: 3.2, layers: 4, strokes: min(600, Int(150 + 1500 * pow(part, 0.7))), round: round)] + left
            waiting = []
            sent = drawn // what was planned and is dropped does not count
            lock.broadcast()
        }
    }

    /// Marks for a part of a picture painted in a manner: its share of all, a few at least.
    private func styled(_ places: [UInt8]) -> Int { min(1500, 60 + limits.strokes * places.reduce(0) { $0 + ($1 > 127 ? 1 : 0) } / max(1, places.count)) }

    func stop() { lock.withLock { ended = true; lock.broadcast() } }
    func pause(_ on: Bool) { lock.withLock { paused = on; lock.broadcast() } }
    private var over: Bool { lock.withLock { ended } }

    /// Draws the whole picture; false when it was stopped.
    func draw() -> Bool {
        if drawn == 0 { began = Date() }
        while var j = lock.withLock({ () -> Job? in job = ended || jobs.isEmpty ? nil : jobs.removeFirst(); return job }) {
            j.base = drawn
            let from = Date(), resting = rested
            lock.withLock { job = j; planned = false; waiting = []; sent = drawn }
            let board = drawn == 0 ? nil : there
            Thread.detachNewThread { [self] in plan(j, on: board) }
            while let layer = next() {
                var i = 0
                while i < layer.count, !stale, !late(j, layer[i]) {
                    let k = layer[i...].firstIndex { $0.ink != layer[i].ink } ?? layer.count
                    guard ink(Array(layer[i..<k])) else { return false }
                    i = k
                }
            }
            lock.withLock { while !planned { lock.wait() } } // the planner has let go of its picture
            if j.only != nil { extra += Date().timeIntervalSince(from) - (rested - resting) }
        }
        lock.withLock { whole = !ended }
        return !over
    }
    /// How many colours a layer may have. Every colour costs as much time as three strokes, so a small change gets few.
    private func colours(_ j: Job) -> Int { j.only == nil ? limits.colours : max(12, min(limits.colours, j.strokes / 12)) }
    /// The picture was changed since this part was planned.
    private var stale: Bool { lock.withLock { job?.round != round } }

    private func plan(_ j: Job, on board: [UInt8]?) {
        final class Ear { let hand: Hand, job: Job; init(_ h: Hand, _ j: Job) { hand = h; job = j } }
        let ear = Ear(self, j), me = Unmanaged.passUnretained(ear).toOpaque(), p = j.subject
        var out = [UInt8](repeating: 255, count: p.rgb.count)
        if j.styled, var s = j.finer ? style?.finer : style {
            p.last.withUnsafeBufferPointer { last in
                painter_style(p.rgb, p.focus, p.last.contains { $0 > 0 } ? last.baseAddress : nil, Int32(p.width), Int32(p.height), &s, Int32(j.only == nil ? j.strokes : limits.strokes), Int32(limits.colours), { me, strokes, n in
                    let ear = Unmanaged<Ear>.fromOpaque(me!).takeUnretainedValue()
                    return ear.hand.take(ear.hand.within(Array(UnsafeBufferPointer(start: strokes, count: Int(n))), ear.job), ear.job)
                }, me, &out)
            }
            lock.withLock { if j.round == round, j.only == nil { result = out }; planned = true; lock.broadcast() }
            return
        }
        func maybe(_ a: [UInt8]?, _ work: (UnsafePointer<UInt8>?) -> Void) { if let a { a.withUnsafeBufferPointer { work($0.baseAddress) } } else { work(nil) } }
        maybe(p.last.contains { $0 > 0 } && j.only == nil ? p.last : nil) { last in maybe(board) { board in maybe(j.only) { only in
            painter_change(p.rgb, p.focus, last, board, only, Int32(p.width), Int32(p.height), Int32(j.strokes), Int32(j.layers), Int32(colours(j)), j.biggest, j.smallest, { me, strokes, n in
                let ear = Unmanaged<Ear>.fromOpaque(me!).takeUnretainedValue()
                return ear.hand.take(Array(UnsafeBufferPointer(start: strokes, count: Int(n))), ear.job)
            }, me, &out)
        } } }
        lock.withLock { if j.round == round { result = out }; planned = true; lock.broadcast() }
    }

    /// Only the marks that lie in the place this job is about, and none of the ground: that is painted already.
    private func within(_ strokes: [PainterStroke], _ j: Job) -> [PainterStroke] {
        guard let only = j.only else { return strokes }
        let w = j.subject.width, h = j.subject.height
        func inside(_ x: Float, _ y: Float) -> Bool { let a = Int(x), b = Int(y); return a >= 0 && b >= 0 && a < w && b < h && only[b * w + a] > 127 }
        return strokes.filter { s in s.layer > 1 && [Float(0.1), 0.5, 0.9].filter { inside(s.x0 + (s.x1 - s.x0) * $0, s.y0 + (s.y1 - s.y0) * $0) }.count >= 2 }
    }

    /// A new layer from the planner. Waits until the hand is nearly through with the ones before, so that the answer comes from its real pace.
    private func take(_ strokes: [PainterStroke], _ j: Job) -> Int32 {
        lock.lock()
        defer { lock.unlock() }
        if ended || j.round != round { return -1 }
        waiting.append(strokes)
        sent += strokes.count
        lock.broadcast()
        while !ended, j.round == round, waiting.count > 1 { lock.wait() }
        if ended || j.round != round { return -1 }
        if j.only != nil { return Int32(j.strokes) }
        // The board takes a stroke more slowly the more there are on it, so what counts is the pace of the last ones, and that it gets slower still.
        let now = Date().timeIntervalSince(began) - rested - min(extra, Self.longer)
        marks.append((drawn, now))
        guard drawn > 300, let old = marks.last(where: { drawn - $0.0 >= 250 }) else { return Int32(j.strokes) }
        let pace = (now - old.1) / Double(drawn - old.0), left = max(j.base == 0 ? 0 : 8, limits.seconds - now)
        var more = left / pace
        for _ in 0..<6 { more = left / (pace * (1 + Self.slowing * more)) }
        return Int32(min(Double(limits.strokes), max(Double(sent), Double(drawn) + more))) - Int32(j.base)
    }

    private func next() -> [PainterStroke]? {
        lock.lock()
        defer { lock.unlock() }
        while waiting.isEmpty, !planned, !ended, job?.round == round { lock.wait() }
        if ended || waiting.isEmpty || job?.round != round { return nil }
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
        if s.layer > 0, let j = lock.withLock({ job }), j.only == nil { let n = j.biggest * pow(j.smallest / j.biggest, Float(min(Int(s.layer), j.layers) - 1) / Float(max(1, j.layers - 1))); lock.withLock { size = n } }
        var done = 0
        for s in strokes {
            guard ready() else { return false }
            if stale { break }
            board.choose(pen ? .freedraw : s.kind == 114 ? .rectangle : .ellipse)
            put(s)
            if drawn == 0 { board.uncover(); first() }
            lock.withLock { drawn += 1 }
            if drawn % 250 == 0, pace { let now = Date().timeIntervalSince(began); FileHandle.standardError.write(Data(String(format: "%6.1f s %d strokes, layer %d, size %.0f, %@\n", now, drawn, s.layer, size, "\(board.spent)").utf8)) }
            var laid = s
            painter_lay(&there, Int32(subject.width), Int32(subject.height), &laid)
            done += 1
        }
        if board.strokesThere != before + done { mend(Array(strokes.prefix(done)), before) }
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
            let seen = board.newest(max(1, board.strokesThere - before))
            let gone = strokes.filter { s in let p = s.kind == 108 ? at(s.x0, s.y0) : at(min(s.x0, s.x1), min(s.y0, s.y1)); return !seen.contains { abs($0.x - p.x) < 1.6 && abs($0.y - p.y) < 1.6 } }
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
