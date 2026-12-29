// Which pointer shows a step, when parts of one task run at the same time (docs/several-pointers.md). Only the bookkeeping; SecondPointers draws.
// Place 0 is Jarvis's own pointer. A part names itself behind a "#" in the step's agent id (src/agent/delegate-tools.js, loop-exec.js) and keeps
// its place, and with it its colour, until it is given back.
struct PointerSlots {
    static let extra = 5 // as many as one call may have parts (MAX_TOGETHER)
    private(set) var taken: [String: Int] = [:]

    mutating func place(for id: String) -> Int {
        guard id.contains("#") else { return 0 }
        if let had = taken[id] { return had }
        let used = Set(taken.values), free = (1...Self.extra).first { !used.contains($0) }
        let place = free ?? 1 + taken.count % Self.extra
        taken[id] = place
        return place
    }

    mutating func free(_ place: Int) { taken = taken.filter { $0.value != place } }
    mutating func freeAll() { taken = [:] }
}
