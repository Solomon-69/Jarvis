// Voice input for the command bar. Voice mode (the mic button, a voice-key tap, listen-on-open) stays
// on until the user stops it: each take ends after a pause, the next one starts at once, and the take
// is sent only if the service says it is meant for the agent (POST /agent/intent), so talk with
// other people and filler words are left out. A voice-key hold is push-to-talk: one take, never left out.
// Every take is corrected with the user's fixed vocabulary fixes as it is heard and, with "Rewrite"
// on, sent as the service's rewrite (recognition errors fixed, fillers dropped) from the same call.
// Listening runs beside the run phase: a running task keeps receiving events while the user speaks,
// and a take is sent like typed text (a steer while a run is going, a follow-up after it ends).
import Foundation
import AppKit

/// Voice-mode state the model keeps beside its published fields.
@MainActor
final class VoiceSession {
    let speech = SpeechInput()
    /// Voice mode: a new take follows each one until the user stops.
    var continuous = false
    /// Takes are checked with the service before they are sent (voice mode, not push-to-talk).
    var checksIntent = false
    var takeStarted = Date()
    /// When the first word of these came, and whether Jarvis was speaking then.
    var wordsBegan: Date?
    var beganOverVoice = false
    /// When the listening began.
    var opened = Date()
    /// The moment "Hey Jarvis" was said: the first take starts there.
    var calledAt: Date?
    /// A request was sent while the user went on talking: the next words belong to the same breath.
    var goesOn = false
    /// Spoken lines left out because the user was talking.
    var hushed: Set<String> = []
    /// The words sent last and when, for a sentence that goes on after a pause.
    var lastSent: (text: String, at: Date)?
    /// "Wait" ended the task before its utterance was finished: that utterance is not sent as a request of its own.
    var halted: Date?
    /// Words that mean stop were heard, not settled yet.
    var halting: Date?
    /// The apps that had the microphone when the conversation opened.
    var othersBefore: Set<String> = []
    /// Takes sent since the conversation opened: the first is always for the app, later ones must sound like it.
    var turns = 0
    /// A conversation left alone closes by itself.
    var clock = ConversationClock(Date())
    var watch: Timer?
    /// Takes in a row that ended empty within a moment of starting: a recognizer that cannot run.
    var quickEmptyTakes = 0
    /// The last take being checked; the next one waits for it, so takes are sent in the order spoken.
    var delivery: Task<Void, Never>?
    /// The vocabulary of the take in progress, also given to the rewrite.
    var vocabulary: [String] = []
    /// Realtime audio: the service sends what it hears to the agent, so takes are never delivered here.
    var direct = false
    /// "Open <app>" at the head of a take starts while the user still speaks (EarlyVoice.swift).
    let early = EarlyVoice()
}

extension HUDModel {
    /// The user typed in the field while voice mode listens: typing takes over, voice mode ends and what is in
    /// the field (a take heard so far plus the keystroke) stays to be edited and sent.
    func typed(_ value: String) {
        if isListening, value != text { endVoice(send: false) }
        text = value
    }

    /// The field opens for typing: what was written and not sent before something was said is there again.
    func takeDraft() {
        if !isListening, text.isEmpty { text = draft }
        if !isListening { draft = "" }
    }

    /// The mic button, a voice-key tap and listen-on-open: starts voice mode, or ends it and sends what was heard.
    func toggleListening() {
        isListening ? endVoice(send: true) : startVoice(continuous: true)
    }

    /// `continuous` false is push-to-talk (a voice-key hold): one take, sent without the intent check.
    /// `calledAt`: "Hey Jarvis" was heard then, and the words after it are the first take.
    func startVoice(continuous: Bool, calledAt: Date? = nil) {
        guard !isListening else { return }
        voice.calledAt = calledAt
        voice.opened = Date()
        voice.turns = 0
        SpeechOutput.shared.stop()
        if !text.isEmpty { draft = text } // the take is shown in the same field
        voice.continuous = continuous
        voice.checksIntent = continuous
        voice.quickEmptyTakes = 0
        isListening = true
        listeningLanguage = languageLine
        if continuous { voice.othersBefore = Set(MicUsers.others()); watchConversation() }
        listen()
    }

    /// Closes a conversation nobody goes on with (ConversationClock); the name opens the next one. "Thanks" or Esc twice ends it at once.
    private func watchConversation() {
        voice.clock = ConversationClock(Date())
        voice.watch?.invalidate()
        voice.watch = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] t in
            MainActor.assumeIsolated {
                guard let self, self.isListening, self.voice.continuous else { t.invalidate(); return }
                guard self.voice.clock.over(Date(), running: self.phase == .running, speaking: SpeechOutput.shared.isSpeaking, talking: !self.text.isEmpty) else { return }
                self.endVoice(send: false)
                self.onConversationEnded?()
            }
        }
    }

    /// Ends voice mode. `send` delivers the take in progress (stop button, voice key); Esc discards it.
    func endVoice(send: Bool) {
        if voice.continuous { ListeningLog.note("conversation over, waiting for the name") }
        voice.continuous = false
        guard isListening else { return }
        // A take that has heard nothing yet is dropped: finishing it only earns a "no audio" error.
        if send, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { voice.speech.finishNow(); return }
        if !send { voice.early.drop(client: client) }
        voice.speech.stop()
        isListening = false
        pointMarks.end()
    }

    private var languageLine: String {
        if case .local(let id, _) = engine {
            return String(ui: "Listening · \(LocalVoiceModels.shared.model(id)?.displayName ?? id) · on this computer")
        }
        let locales = SpeechLanguage.locales(for: settings.speechLanguage)
        return locales.count == 1 ? String(ui: "Listening in \(SpeechLanguage.displayName(locales[0])) · on this Mac") : ""
    }

    private var engine: SpeechEngine { .preferred(settings) }
}

extension SpeechEngine {
    /// A local model when it is chosen and installed (or the
    /// list is not read yet: the service then says what is wrong); otherwise Apple's recognizer on this
    /// Mac, so a choice that cannot run still listens instead of failing. The command bar and onboarding share it.
    @MainActor static func preferred(_ settings: AppSettings) -> SpeechEngine {
        if let id = LocalVoiceModels.modelID(engine: settings.speechEngine),
           LocalVoiceModels.shared.list == nil || LocalVoiceModels.shared.model(id)?.installed == true {
            return .local(model: id, port: settings.servicePort)
        }
        return .apple(SpeechLanguage.locales(for: settings.speechLanguage))
    }
}

extension HUDModel {
    private func listen() {
        capturePointer()
        pointMarks.begin()
        text = ""
        voice.takeStarted = Date()
        voice.vocabulary = Vocabulary.collect(extra: settings.vocabulary + (OwnName.current.map { ", \($0.name)" } ?? ""))
        voice.early.newTake()
        let fixes = settings.vocabulary, since = voice.calledAt
        voice.calledAt = nil
        voice.speech.start(
            engine: engine,
            vocabulary: voice.vocabulary,
            continuous: voice.continuous,
            pause: settings.voicePause,
            since: since,
            onPartial: { [weak self] in
                guard let self else { return }
                text = WakePhrase.strip(WakePhrase.spelled(Vocabulary.correct($0, extra: fixes)), first: voice.turns == 0)
                SpeechInput.logHeard(text)
                if !text.isEmpty, voice.wordsBegan == nil { voice.wordsBegan = Date(); voice.beganOverVoice = SpeechOutput.shared.spokeLately }
                if text.isEmpty { voice.wordsBegan = nil }
                SpeechOutput.shared.bargeIn($0) // the user talks over spoken feedback: it stops at once
                if voice.turns == 0 || !elsewhere { voice.early.first = voice.turns == 0; voice.early.heard(text, quiet: voice.speech.isQuiet, client: client) } // the service leaves out its own voice (early.js)
                pointMarks.heardSoFar(text)
                haltAtOnce(text)
            },
            onUtterance: { [weak self] in self?.utteranceHeard($0) },
            onLevel: { [weak self] in self?.push(level: $0) },
            onEnd: { [weak self] final, error in self?.takeEnded(final, error: error) })
    }

    /// A finished utterance in continuous mode (the recognizer's segments joined until the speaker pauses,
    /// SpeechInput+Pause.swift): deliver while the mic stays live.
    private func utteranceHeard(_ raw: String) {
        let line = WakePhrase.spelled(Vocabulary.correct(raw, extra: settings.vocabulary))
        let called = WakePhrase.calls(in: line)
        if called { voice.othersBefore = Set(MicUsers.others()); voice.turns = 0; voice.lastSent = nil; voice.clock.meant(Date()) }
        let heard = WakePhrase.strip(line, first: voice.turns == 0).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !heard.isEmpty else { return }
        capturePointer()
        voice.quickEmptyTakes = 0
        if voice.checksIntent, saidStop(heard) { return }
        let (send, point) = pointMarks.finish(heard)
        if send { deliver(heard, point: point) } else { keepMarkCommand() }
    }

    /// Another app began to take the user's words down (dictation, a call) after Jarvis was called: only "Hey Jarvis" is for this one.
    /// One that already had the microphone then does not count: some keep it open all day, and every further word was lost to them.
    private var elsewhere: Bool { !Set(MicUsers.others()).subtracting(voice.othersBefore).isEmpty }

    /// "Wait", "hold on", "stop": the task ends as soon as the voice falls quiet after them, not when the pause that ends an utterance is over
    /// (two seconds after "wait", which could go on). Without the quiet "stop the music" would end it at its first word.
    private func haltAtOnce(_ heard: String) {
        let means = WakePhrase.halts(heard)
        if means { voice.halting = Date() } else if heard.split(separator: " ").count > 1 { voice.halting = nil } // "stop the music"
        guard voice.checksIntent, voice.speech.isQuiet || heard.isEmpty, voice.turns == 0 || !elsewhere else { return }
        // A short "stop" is sometimes read once more as "Ta", or as nothing: what it was first counts, unless more words came.
        let was = voice.halting.map { Date().timeIntervalSince($0) < 0.7 } == true && heard.split(separator: " ").count < 2
        guard means || was else { return }
        voice.halting = nil
        // Between two parts of a task the bar holds no run of its own, and the service works on: it is told all the same.
        guard phase == .running else { if means { stopRun() }; return }
        voice.halted = Date()
        voice.early.drop(client: client)
        stopRun()
    }

    /// "Stop" and "thanks, that's all" are for the app itself, at once and without a model.
    private func saidStop(_ heard: String) -> Bool {
        let justHalted = voice.halted.map { Date().timeIntervalSince($0) < 6 } == true
        if (WakePhrase.halts(heard) && (phase == .running || justHalted)) || (justHalted && heard.split(separator: " ").count < 2) {
            voice.halted = nil
            voice.early.drop(client: client)
            if phase == .running { stopRun() }
            return true
        }
        let stops = WakePhrase.stops(heard)
        guard stops || WakePhrase.endsConversation(heard) else { return false }
        voice.early.drop(client: client)
        if WakePhrase.stopsListening(heard) { Task { await client.windDown() } } // small tasks end with it, an important one is finished
        SpeechOutput.shared.stop()
        endVoice(send: false)
        onConversationEnded?()
        return true
    }

    /// A bare "标注一下" or "关闭标注" is the bar's own (PointMarks): it is not sent, and its early action is dropped.
    private func keepMarkCommand() {
        voice.early.drop(client: client)
        voice.early.newTake()
    }

    private func takeEnded(_ final: String?, error: String?) {
        let heard = WakePhrase.strip(WakePhrase.spelled(Vocabulary.correct(final ?? "", extra: settings.vocabulary)), first: voice.turns == 0).trimmingCharacters(in: .whitespacesAndNewlines)
        let age = Date().timeIntervalSince(voice.takeStarted)
        voice.quickEmptyTakes = heard.isEmpty && age < 1.5 ? voice.quickEmptyTakes + 1 : 0
        let (send, point) = pointMarks.finish(heard)
        if send { deliver(heard, point: point) } else if !heard.isEmpty, !send { keepMarkCommand() }
        // A dropped connection after a while is retried; one that fails at once ends voice mode.
        let recoverable = error == nil ? voice.quickEmptyTakes < 3 : age > 5
        if voice.continuous, recoverable {
            listen()
            return
        }
        isListening = false
        pointMarks.end()
        voice.continuous = false
        text = ""
        if let error { voiceFailed(error) } else if voice.quickEmptyTakes >= 3 { voiceFailed(String(ui: "Voice input keeps stopping")) }
    }

    /// The user had only paused: sent at once after a short quiet, the words before were not the whole of it.
    private func inOneBreath(_ words: String, after sent: String) -> Bool {
        guard let pause = voice.speech.resumedAfter, pause < VoicePause.breath, !SpokenClauses.newAfterQuestion(words, after: sent) else { return false }
        return !SpokenClauses.isRequest(words)
    }

    /// In voice mode the service first says whether the take is meant for the agent; push-to-talk is
    /// always sent. With Rewrite on, both send the rewrite from that call (push-to-talk waits at most 3 s).
    private func deliver(_ words: String, point: [String: Any]? = nil) {
        // A sentence that goes on after a pause is put back together, or the rest would mean nothing.
        let before = voice.lastSent.flatMap { voice.checksIntent && (SpokenClauses.goesOn(words, after: $0.text, seconds: Date().timeIntervalSince($0.at)) || inOneBreath(words, after: $0.text)) ? $0.text : nil }
        let heard = before.map { $0 + " " + words } ?? words
        voice.lastSent = (heard, Date())
        NSLog("Jarvis: voice take heard: \(heard)")
        SpeechOutput.shared.note("take heard \(heard) (speaking \(SpeechOutput.shared.isSpeaking))")
        // Engines without partial results (some local models) interrupt here, when the user's words arrive whole.
        SpeechOutput.shared.bargeIn(heard)
        let rewrite = settings.voiceRewrite, vocabulary = voice.vocabulary
        let spoken = SpeechOutput.shared.recentLines, overVoice = voice.beganOverVoice
        voice.wordsBegan = nil
        let settled = voice.early.settle(heard, client: client)
        guard voice.checksIntent else {
            guard rewrite else { deliverPushToTalk(heard, point: point, after: settled); return }
            listeningLanguage = String(ui: "Rewriting: \(heard)")
            let previous = voice.delivery
            voice.delivery = Task {
                await previous?.value
                await settled()
                let verdict = await client.intent(heard, rewrite: true, vocabulary: vocabulary, ptt: true, timeout: 3)
                if let on = verdict?.feedback { setVoiceFeedback(on); return }
                submit(verdict?.text ?? heard, point: point)
            }
            return
        }
        // The words right after "Hey Jarvis" or the Talk button are for the app; what follows has to sound like it.
        let first = voice.turns == 0 || voice.goesOn || before != nil
        voice.goesOn = false
        if !first, elsewhere { voice.early.drop(client: client); NSLog("Jarvis: voice take left to the app that records"); return }
        voice.turns += 1
        let previous = voice.delivery
        voice.delivery = Task {
            await previous?.value
            await settled()
            var verdict = await client.intent(heard, rewrite: rewrite, vocabulary: vocabulary, spoken: spoken, commandsOnly: first, strict: !first, overVoice: overVoice)
            // The service restarts with the app: wait for it rather than send a take nobody checked.
            var waited = 0
            while verdict == nil, waited < 20 {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                waited += 1
                verdict = await client.intent(heard, rewrite: rewrite, vocabulary: vocabulary, spoken: spoken, commandsOnly: first, strict: !first, overVoice: overVoice)
            }
            if let on = verdict?.feedback { setVoiceFeedback(on); return }
            SpeechOutput.shared.note("take verdict \(verdict?.instruction ?? true) \(verdict?.reason ?? "")")
            if verdict?.instruction == false {
                                NSLog("Jarvis: voice take left out (\(verdict?.reason ?? ""))")
                if verdict?.room == true { overheard() }
                if verdict?.goesOn == true { voice.goesOn = true } // "Jarvis, can you?" … "open the garden page": the request itself comes now
                return
            }
            let sent = verdict?.text ?? heard
            voice.clock.meant(Date())
            if sent != heard { NSLog("Jarvis: voice take rewritten: \(heard) -> \(sent)") }
            submit(sent, point: point)
        }
    }

    /// A voice error never ends a running task: it only shows in the activity line.
    private func voiceFailed(_ message: String) {
        if phase != .running { phase = .failed(message) }
        activity = message
    }

    private func push(level: CGFloat) {
        levels = Array(levels.dropFirst()) + [max(0.12, min(1, level))]
    }
}
