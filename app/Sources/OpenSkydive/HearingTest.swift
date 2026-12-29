// "How well does it hear me?": the person says the name ten times when asked to, in their own voice, and sees how often it was heard. It goes through the same
// ears as every call (WakeWord); a call heard meanwhile is counted and opens no conversation. Nothing that is said is kept, only the count and the day.
import SwiftUI

@MainActor
final class HearingTest: ObservableObject {
    static let shared = HearingTest()
    struct Result: Codable, Equatable { var heard: [Bool]; var day: Date; var count: Int { heard.filter { $0 }.count } }
    enum State: Equatable { case idle, ready, saying(Int), done }
    /// How each call is said: the ways it was missed most.
    enum Way: CaseIterable { case normal, hey, quick, soft, away }
    static let rounds: [Way] = [.normal, .hey, .quick, .soft, .away, .normal, .hey, .quick, .soft, .away]
    /// The ear counts one call in four seconds.
    private static let each: TimeInterval = 5.2, before: TimeInterval = 2.5, seen: TimeInterval = 1.1
    @Published private(set) var state = State.idle
    @Published private(set) var heard: [Bool] = []
    @Published private(set) var last: Result?
    private var task: Task<Void, Never>?
    private static let key = "hearingTest"

    init() { last = UserDefaults.standard.data(forKey: Self.key).flatMap { try? JSONDecoder().decode(Result.self, from: $0) } }

    var isRunning: Bool { state == .ready || { if case .saying = state { return true }; return false }() }

    /// True when the call belongs to the test.
    func took() -> Bool {
        guard case .saying(let i) = state else { return state == .ready }
        if heard.indices.contains(i) { heard[i] = true }
        return true
    }

    func begin() {
        guard !isRunning else { return }
        heard = Array(repeating: false, count: Self.rounds.count)
        state = .ready
        task = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Self.before))
            for i in Self.rounds.indices {
                guard let self, !Task.isCancelled else { return }
                self.state = .saying(i)
                try? await Task.sleep(for: .seconds(Self.each))
                if self.heard[i] { try? await Task.sleep(for: .seconds(0.1)) }
            }
            guard let self, !Task.isCancelled else { return }
            let r = Result(heard: self.heard, day: Date())
            self.last = r
            if let data = try? JSONEncoder().encode(r) { UserDefaults.standard.set(data, forKey: Self.key) }
            self.state = .done
        }
    }

    func stop() { task?.cancel(); state = .idle }

    static func words(_ way: Way, name: String) -> (say: String, how: String) {
        switch way {
        case .normal: return (name, String(ui: "as you always do"))
        case .hey: return ("Hey \(name)", String(ui: "as you always do"))
        case .quick: return ("Hey \(name)", String(ui: "quickly"))
        case .soft: return (name, String(ui: "softly"))
        case .away: return ("Hey \(name)", String(ui: "with your head turned away"))
        }
    }
}

struct HearingTestRow: View {
    @ObservedObject private var test = HearingTest.shared
    @ObservedObject var settings: AppSettings
    private var name: String { OwnName.current?.name ?? WakePhrase.name }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text("How well does it hear me?")
                    Text(verbatim: line).font(.callout).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
                Button(test.isRunning ? String(ui: "Stop") : String(ui: "Start the test")) { test.isRunning ? test.stop() : test.begin() }.disabled(!settings.wakeWord)
            }
            if case .saying(let i) = test.state {
                let w = HearingTest.words(HearingTest.rounds[i], name: name)
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(verbatim: "“\(w.say)”").font(.title2.weight(.semibold))
                    Text(verbatim: w.how).foregroundStyle(.secondary)
                    Spacer()
                    if test.heard[i] { Image(systemName: "checkmark.circle.fill").foregroundStyle(.green).transition(.scale.combined(with: .opacity)) }
                }
            }
            if test.isRunning || test.state == .done { dots }
        }
        .animation(.snappy(duration: 0.25), value: test.state)
        .animation(.snappy(duration: 0.25), value: test.heard)
        .onDisappear { test.stop() }
    }

    private var dots: some View {
        HStack(spacing: 6) {
            ForEach(HearingTest.rounds.indices, id: \.self) { i in
                Capsule().fill(color(i)).frame(height: 6)
            }
        }
        .accessibilityHidden(true)
    }

    private func color(_ i: Int) -> Color {
        if test.heard.indices.contains(i), test.heard[i] { return .green }
        if case .saying(let now) = test.state { return i == now ? .accentColor : i < now ? .orange : .secondary.opacity(0.25) }
        return test.state == .done ? .orange : .secondary.opacity(0.25)
    }

    private var line: String {
        if !settings.wakeWord { return String(ui: "Turn on listening for its name first.") }
        switch test.state {
        case .ready: return String(ui: "Say each line when it appears. It takes a minute.")
        case .saying(let i): return String(ui: "\(i + 1) of \(HearingTest.rounds.count)")
        default:
            guard let r = test.last else { return String(ui: "Say the name ten times and see how often it is heard. Nothing is kept but the count.") }
            return String(ui: "It heard you \(r.count) of \(r.heard.count) times.") + " " + r.day.formatted(date: .abbreviated, time: .shortened)
        }
    }
}
