// The elements of the last dump of each app, and the numbers they were shown with.
import ApplicationServices
import Foundation
import OSDNativeSupport

final class AXStore {
    private let lock = NSLock()
    private var byPID: [pid_t: [Int: AXUIElement]] = [:]
    private var labelsByPID: [pid_t: [Int: String]] = [:] // the value a text element showed when dumped
    private var captureByPID: [pid_t: String] = [:]
    private var numbersByPID: [pid_t: [AXKey: Int]] = [:] // the number each element was last shown with
    private var nextCaptureSeq: UInt64 = 0

    @discardableResult
    func set(pid: pid_t, elements: [Int: AXUIElement], labels: [Int: String] = [:]) -> String {
        lock.withLock {
            nextCaptureSeq += 1
            let cid = "c\(nextCaptureSeq)"
            byPID[pid] = elements
            labelsByPID[pid] = labels
            captureByPID[pid] = cid
            return cid
        }
    }
    func captureId(pid: pid_t) -> String? { lock.withLock { captureByPID[pid] } }
    func verifyCapture(pid: pid_t, expected: String) throws {
        let cur = captureId(pid: pid)
        guard cur == expected else {
            throw NativeError.notFound("stale capture_id \(expected) (current is \(cur ?? "none")); observe again")
        }
    }
    /// The numbers the app's elements had in the last dump, so a new dump can keep them.
    func numbers(pid: pid_t) -> [AXKey: Int] { lock.withLock { numbersByPID[pid] ?? [:] } }
    func keep(numbers: [AXKey: Int], pid: pid_t) { lock.withLock { numbersByPID[pid] = numbers } }
    func label(pid: pid_t, index: Int) -> String? { lock.withLock { labelsByPID[pid]?[index] } }
    func element(pid: pid_t, index: Int) -> AXUIElement? { lock.withLock { byPID[pid]?[index] } }
    func allElements(pid: pid_t) -> [Int: AXUIElement] { lock.withLock { byPID[pid] ?? [:] } }
    func pids() -> [pid_t] { lock.withLock { Array(byPID.keys) } }
    func prune(keep: (pid_t) -> Bool) {
        lock.withLock {
            byPID = byPID.filter { keep($0.key) }
            labelsByPID = labelsByPID.filter { keep($0.key) }
            captureByPID = captureByPID.filter { keep($0.key) }
            numbersByPID = numbersByPID.filter { keep($0.key) }
        }
    }
    func clear(pid: pid_t? = nil) {
        lock.withLock {
            if let pid {
                byPID.removeValue(forKey: pid); labelsByPID.removeValue(forKey: pid); captureByPID.removeValue(forKey: pid)
                numbersByPID.removeValue(forKey: pid)
            } else {
                byPID.removeAll(); labelsByPID.removeAll(); captureByPID.removeAll(); numbersByPID.removeAll()
            }
        }
    }
}

/// An element as a dictionary key: two references to one element are equal.
struct AXKey: Hashable {
    let el: AXUIElement
    static func == (a: AXKey, b: AXKey) -> Bool { CFEqual(a.el, b.el) }
    func hash(into h: inout Hasher) { h.combine(CFHash(el)) }
}

/// Numbers for the elements of one dump. An element keeps the number it had in the dump before, and only new ones get new
/// numbers, so a result can say just what changed and the numbers an agent already holds stay true.
final class Numbering {
    private let before: [AXKey: Int]
    private(set) var now: [AXKey: Int] = [:]
    private(set) var count = 0
    private var fresh: Int
    init(before: [AXKey: Int]) {
        let top = (before.values.max() ?? -1) + 1
        self.before = top > 6000 ? [:] : before
        fresh = top > 6000 ? 0 : top
    }
    func take(_ el: AXUIElement) -> Int {
        count += 1
        let k = AXKey(el: el)
        if let n = before[k], now[k] == nil { now[k] = n; return n }
        let n = fresh
        fresh += 1
        if now[k] == nil { now[k] = n }
        return n
    }
}
