// The service's events: which run they belong to, and what each does to the bar.
import AppKit
import Foundation
import CoreGraphics

extension HUDModel {
    // MARK: Events

    func followEvents() {
        guard eventsTask == nil else { return }
        let stream = client.events()
        eventsTask = Task { [weak self] in
            for await event in stream { self?.handle(event) }
        }
    }

    private func followOther(_ event: AgentEvent) {
        guard let run = event.runID, run != runID, run != lastRunID, !ended.contains(run) else { return }
        var over = false
        if case .final = event { over = true }
        if case .status(_, let state, _) = event { over = ["stopped", "error", "done"].contains(state) }
        otherQuiet?.cancel()
        if over { if otherRun != nil { otherRun = nil }; return }
        if otherRun != run { otherRun = run }
        otherQuiet = Task { [weak self] in
            try? await Task.sleep(for: .seconds(25))
            if !Task.isCancelled { self?.otherRun = nil }
        }
    }

    private func handle(_ event: AgentEvent) {
        if case .control(let on, let client) = event { onControl(on ? .init(client: client) : .nobody); return }
        if case .leave = event { return NSApp.terminate(nil) } // the pointer and the Dock go back in applicationWillTerminate
        if case .sounds(let rules) = event { return SoundEar.shared.set(rules) }
        if case .doing(let run, let words, let app) = event {
            if run == nil || run == runID || !ended.contains(run ?? "") { now(words.replacingOccurrences(of: "{app}", with: app.map(Self.appName) ?? String(ui: "the app")), told: run.map { !$0.hasPrefix("mcp:") } ?? false) }
            return
        }
        if case .final(let run, _, _, _) = event, run == runID || run == otherRun { now("", told: true) } // the task is over, and so is its last action
        followOther(event)
        if case .status(_, "alive", _) = event { return } // only says that the task goes on (runs.js beat)
        // A ring the planner drew (mark_screen) shows whoever's run it is: this bar's, a decider's or an MCP agent's.
        if case .mark(_, let at, let label, let seconds, let strokes) = event { pointMarks.circle(at, label: label, seconds: seconds, strokes: strokes); return }
        // Step events drive the on-screen cursors for every agent, including direct MCP clients and
        // runs started by other callers; only this bar's own active run updates `activity`.
        if case .step(let run, let agentID, let agent, let app, let action, let label, let point) = event {
            let line = Self.describe(action: action, app: app, label: label)
            let name = Self.displayAgent(agent)
            let key = agentID ?? name
            if let run, phase != .running, run != runID, run != lastRunID, !ended.contains(run) {
                foreign.insert(run)
                if foreign.count > 200 { foreign.removeAll() }
            } else if let run, mine(run), phase == .running {
                activeAgentID = key
                activity = line
                note(line)
            }
            onStep?(key, name, point, line)
            if let action, ["type", "key", "fill"].contains(action) { onTyping() }
            return
        }
        if phase != .running, let run = event.runID, run != runID, run != lastRunID, !ended.contains(run) {
            foreign.insert(run)
            if foreign.count > 200 { foreign.removeAll() }
            return
        }
        switch event {
        case .status(let run, let state, let message):
            guard mine(run), phase == .running else { return }
            if ["stopped", "error", "done"].contains(state) { finish(run, ok: state == "done", text: message ?? state); return }
            guard message != "steered" else { return }
            if state == "waiting" { doingOver?.cancel(); doing = String(ui: "Your turn") } else if doing == String(ui: "Your turn") { doing = "" }
            activity = HumanWords.step(state, message)
            note(activity)
        case .step, .mark, .control, .doing, .sounds, .leave:
            break
        case .voice(let chunk):
            voiceEvent(chunk)
        case .text(let run, let delta):
            guard mine(run), phase == .running else { return }
            activity = String((activity + delta).suffix(120))
            if streaming, !transcript.isEmpty { transcript[transcript.count - 1] += delta } else { transcript.append(delta); streaming = true }
        case .aside(let run, let text, let beside):
            guard mine(run), phase == .running else { return }
            if text.isEmpty { aside = nil; return } // it has served: a new round of the game begins
            note(text)
            recall.record(text, ok: true)
            asideBeside = beside
            aside = text
        case .final(let run, let ok, let text, let code):
            guard mine(run) else { return }
            if code == "nothing" { rest(run); return } // the words asked for nothing: nothing shows
            offersModel = code == "no_model" // fixed under Settings › Model
            offersBrowser = code.flatMap { $0.hasPrefix("browser_off:") ? String($0.dropFirst("browser_off:".count)) : nil }
            offersShow = ok && code == "show_me" // before the end is drawn: a card with a button always comes (shows)
            finish(run, ok: ok, text: text)
        }
    }

    /// An action whose end nobody tells (another program's step) is told of this long; an action of a run stands until its own end.
    static let tellsFor = 3.5, atEnd = 0.25

    /// The action that has just begun, for the pill at the orb; no words: it is over. `told`: its end will be told as well.
    private func now(_ words: String, told: Bool) {
        doingOver?.cancel()
        if !words.isEmpty {
            doing = words
            onAct()
            if told { return }
        }
        let rest = words.isEmpty ? Self.atEnd : Self.tellsFor // one action after another: no flicker in between
        doingOver = Task { [weak self] in
            try? await Task.sleep(for: .seconds(rest))
            if !Task.isCancelled { self?.doing = "" }
        }
    }

    /// An event belongs to the current run; before its id is known, any run that has not ended here.
    /// A voice event of this bar's run, also once it ended: the spoken answer arrives after the final event (the voice
    /// line is made from it), so an ended run of ours still speaks; another client's run never does.
    func ownsVoice(_ run: String?) -> Bool {
        guard let run else { return true }
        if run == runID { return true }
        return !foreign.contains(run) && (ended.contains(run) || run == lastRunID)
    }

    func mine(_ run: String?) -> Bool {
        guard let run else { return true }
        if let runID { return run == runID }
        return !ended.contains(run) && !foreign.contains(run) && run != lastRunID
    }

    /// Ends the run without a word on the screen.
    private func rest(_ run: String?) {
        guard phase == .running else { return }
        markEnded(runID ?? run)
        phase = .idle
        activity = ""
        onRunEnded?(activeAgentID)
        activeAgentID = nil
    }

    private func finish(_ run: String?, ok: Bool, text: String) {
        guard phase == .running else { return }
        markEnded(runID ?? run)
        aside = nil // the task's own answer takes the card
        let shown = shows(ok, text) // decided first: a card that came up only to go again would blink
        if shown { phase = ok ? .finished(true) : .failed(text) }
        activity = !ok && HumanWords.isTechnical(text) ? HumanWords.reason(text) : text.isEmpty ? (ok ? String(ui: "Done") : String(ui: "Failed")) : text
        note(activity)
        recall.record(activity, ok: ok)
        if !shown { phase = .idle; activity = "" }
        onRunEnded?(activeAgentID)
        activeAgentID = nil
        // Corrections typed before the run's id arrived, for a run that ended that fast.
        guard !pending.isEmpty else { return }
        let rest = pending
        pending.removeAll()
        self.text = rest.map(\.text).joined(separator: "\n")
        pointer = nil
        submit()
    }
}
