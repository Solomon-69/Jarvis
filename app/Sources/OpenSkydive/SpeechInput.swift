// Voice input. Engines behind one StreamingRecognizer contract: Apple on this Mac (AppleASR: SpeechAnalyzer
// dictation on macOS 26+, streaming, with the user's vocabulary; LegacyASR: SFSpeechRecognizer before that),
// or a local model the service runs (LocalASR). Nothing is sent off this Mac. In continuous mode the microphone stays
// open and the recognizer's utterances are joined until the speaker pauses (SpeechInput+Pause.swift, issue #49);
// LegacyASR takes end at that pause, a single take at 1.6 s. A silent take recycles after 45 s. A take whose microphone
// delivers nothing for 3 s ends with an error and voice mode starts the next one.
import AVFoundation
import Speech

enum SpeechEngine {
    /// On-device dictation in these languages; with several, the one that was spoken is found by itself (MultiASR).
    case apple([Locale])
    /// A local model (src/voice), streamed to the service on this port.
    case local(model: String, port: Int)
}

@MainActor
final class SpeechInput {
    /// This take's place at the shared microphone.
    private var mic: UUID?
    private var recognizer: StreamingRecognizer?
    private var latest = ""
    private var committed: [String] = []
    private var streamingUtterances = false
    /// Realtime audio: no recycle of a silent take, and more time for the last words after finishNow.
    private var keepsOpen = false
    /// Continuous mode (all but realtime audio): segments are joined into utterances here, at pauses.
    private var joinsSegments = false
    /// The requests of the utterance in progress that were sent while the user went on talking.
    private var sent: [SpokenClauses.Cut] = []
    private var onClause: ((String) -> Void)?
    /// The recognizer ends utterances at its own endpoint (local models), so `cut` is not needed.
    private var endpointed = false
    /// Seconds of quiet after a finished sentence that deliver the joined segments (VoicePause).
    private var basePause = VoicePause.standard
    /// When the microphone last heard sound: speech that resumes holds delivery before any word is recognized.
    var sound = SoundGate()
    /// The voice has fallen quiet and these words hold all that was said: whoever acts on them need not wait for more.
    private(set) var isQuiet = false
    /// The live text of the segment in progress (joinsSegments), empty once it is finalized.
    private var segment = ""
    /// When the recognizer last reported new words: a pause is measured from here, not from a finalization.
    private var lastWords = Date()
    private var cutSent = false
    /// When the words in progress began, when the voice of those sent before ended, and the pause between the two.
    private var began: Date?, spokeUntil: Date?
    private(set) var resumedAfter: TimeInterval?
    private var lastChange = Date()
    private var lastActivity = Date()
    /// When the microphone last delivered a buffer (nil: no microphone, e.g. a scripted take).
    private var lastAudio: Date?
    private var generation = 0
    /// When the words sent last stopped sounding: the clock of a spoken request starts here (AgentClient.run).
    static var lastSound: Date?
    private var silenceTimer: Timer?
    private var finalTimer: Timer?
    private var onEnd: ((String?, String?) -> Void)?
    private var flush: () -> Void = {}

    func start(engine choice: SpeechEngine, vocabulary: [String] = [], continuous: Bool = false, pause: TimeInterval = VoicePause.standard, since: Date? = nil,
               onPartial: @escaping (String) -> Void, onUtterance: @escaping (String) -> Void = { _ in }, onClause: ((String) -> Void)? = nil,
               onLevel: @escaping (CGFloat) -> Void, onEnd: @escaping (String?, String?) -> Void) {
        self.onEnd = onEnd
        latest = ""
        committed = []
        streamingUtterances = false
        joinsSegments = false
        sent = []
        self.onClause = onClause
        endpointed = false
        basePause = continuous ? VoicePause.clamp(pause) : 1.6 // a single take (push-to-talk, onboarding) keeps 1.6 s
        sound = SoundGate()
        keepsOpen = false
        segment = ""
        cutSent = false
        lastChange = Date()
        lastActivity = Date()
        lastAudio = nil
        generation += 1
        let take = generation
        // Recognizer callbacks come from background queues; each hops to the main actor for this take only.
        func onMain(_ body: @escaping @MainActor (SpeechInput) -> Void) -> () -> Void {
            { [weak self] in
                Task { @MainActor in
                    guard let self, take == self.generation else { return }
                    body(self)
                }
            }
        }
        gone.reset()
        let gone = gone
        let partial: (String) -> Void = { text in
            let at = gone.stamp
            onMain { $0.heard(partial: gone.new(in: text, stamp: at), onPartial: onPartial) }()
        }
        let utterance: (String) -> Void = { text in
            let at = gone.stamp
            onMain {
                let new = gone.new(in: text, stamp: at)
                if !new.isEmpty || text.isEmpty { $0.heard(utterance: new, onPartial: onPartial, onUtterance: onUtterance) }
            }()
        }
        let finished = onMain { $0.end(error: nil) }
        flush = { [weak self] in self?.flushSegments(onPartial: onPartial, onUtterance: onUtterance) }
        let failed: (String) -> Void = { message in onMain { $0.end(error: message) }() }
        let level: (CGFloat) -> Void = { value in
            DispatchQueue.main.async { onLevel(value) }
            onMain { $0.sound.hear(value) }()
        }
        Task {
            // Only the recognizer of older systems (LegacyASR) needs Speech Recognition; every other one only the microphone.
            var dictation: [Locale] = [], isLegacy = false
            if case .apple(let locales) = choice {
                if #available(macOS 26, *) { for l in locales { if let d = await AppleASR.supportedLocale(for: l), !dictation.contains(d) { dictation.append(d) } } }
                isLegacy = dictation.isEmpty
            }
            guard await Self.mayListen(speech: isLegacy) else {
                end(error: String(ui: "Allow the microphone in Settings to talk to Jarvis"))
                return
            }
            guard take == generation else { return } // stopped while macOS asked for access
            switch choice {
            case .local(let model, let port):
                recognizer = LocalASR(model: model, port: port, query: ["phrases": vocabulary.joined(separator: ",")], onPartial: partial, onUtterance: utterance,
                                      onFinished: finished, onError: failed)
                joinsSegments = continuous
                endpointed = true
            case .apple(let locales):
                if #available(macOS 26, *), let first = dictation.first {
                    recognizer = dictation.count > 1
                        ? MultiASR(locales: dictation, vocabulary: vocabulary, onPartial: partial, onUtterance: utterance, onFinished: finished, onError: failed)
                        : AppleASR(locale: first, vocabulary: vocabulary, onPartial: partial, onUtterance: utterance, onFinished: finished, onError: failed)
                    joinsSegments = continuous
                } else if let legacy = LegacyASR(locale: locales.first ?? Locale(identifier: "en-US"), vocabulary: vocabulary, onPartial: partial,
                                                 onUtterance: utterance, onFinished: finished) {
                    recognizer = legacy
                } else {
                    end(error: String(ui: "Speech recognition is unavailable"))
                    return
                }
            }
            guard let recognizer else { return }
            let sink: (AVAudioPCMBuffer) -> Void = { recognizer.append($0) }
            if let scripted = Self.scripted {
                // Scripted end-to-end check: each take plays the next recording into the same pipeline instead
                // of the microphone (OPENSKYDIVE_VOICE_FILE, paths joined by ":"); later takes hear nothing.
                // The scripted take drives the level meter too, so a recording shows the voice waveform.
                let metered: (AVAudioPCMBuffer) -> Void = { buffer in
                    sink(buffer)
                    level(Self.rms(buffer))
                }
                startSilenceTimer()
                if take <= scripted.count { Self.feed(file: URL(fileURLWithPath: scripted[take - 1]), into: metered) }
                return
            }
            lastAudio = Date()
            do {
                mic = try Microphone.shared.add(since: since) { buffer in
                    sink(buffer)
                    level(Self.rms(buffer))
                    onMain { $0.lastAudio = Date() }()
                }
            } catch {
                end(error: error.localizedDescription)
                return
            }
            startSilenceTimer()
        }
    }

    /// Live text after the last finalized utterance (streaming), or all of the take so far.
    private let gone = SentWords()

    private func heard(partial: String, onPartial: (String) -> Void) {
        // A partial emptied after a finalization is no new word: the pause still counts from the last one.
        if partial != segment, !partial.isEmpty { lastWords = Date(); if began == nil { began = Date() } }
        segment = partial
        let display = streamingUtterances ? partial : rest(Self.join(committed + (partial.isEmpty ? [] : [partial])))
        let before = isQuiet
        isQuiet = recognizer?.settled == true && !display.isEmpty
        guard display != latest else { if isQuiet, !before { onPartial(display) }; return }
        (latest, lastChange, lastActivity, cutSent) = (display, Date(), Date(), false)
        onPartial(display)
    }

    private func heard(utterance: String, onPartial: (String) -> Void, onUtterance: (String) -> Void) {
        lastActivity = Date()
        cutSent = false
        if streamingUtterances {
            latest = ""; onPartial(""); onUtterance(utterance)
        } else {
            // No words before it (an offline model's placeholder): the speech ended with the last sound.
            if endpointed, segment.isEmpty || segment == Self.speaking { lastWords = speechEnd(after: lastWords) }
            Self.logUtterance(utterance, held: committed.count, since: lastWords)
            segment = ""
            committed.append(utterance)
            latest = rest(Self.join(committed))
            lastChange = Date()
            onPartial(latest)
        }
    }

    /// Delivers the joined segments as one utterance (joinsSegments) and starts the next one.
    private func flushSegments(onPartial: (String) -> Void, onUtterance: (String) -> Void) {
        let text = heardSoFar
        // How long the speaker had been quiet when these words began, counted from the end of those sent before.
        resumedAfter = spokeUntil.map { (began ?? Date()).timeIntervalSince($0) }
        spokeUntil = sound.known ? sound.last : lastWords; began = nil
        gone.sent(segment.isEmpty || segment == Self.speaking ? committed.last ?? "" : segment)
        committed = []; segment = ""; latest = ""; sent = []
        cutSent = false
        recognizer?.flushed()
        onPartial("")
        if !text.isEmpty { onUtterance(text) }
    }

    /// The joined segments and the live one, without the speaking placeholder.
    private var heardSoFar: String {
        sent.reduce(Self.join(committed + (segment.isEmpty || segment == Self.speaking ? [] : [segment]))) { SpokenClauses.rest(of: $0, after: $1) }
    }

    /// The words not sent yet. A request the user has finished, with the next one begun, is sent at once (SpokenClauses).
    private func rest(_ text: String) -> String {
        var left = sent.reduce(text) { SpokenClauses.rest(of: $0, after: $1) }
        while joinsSegments, let onClause, let cut = SpokenClauses.cut(left) {
            sent.append(cut)
            left = SpokenClauses.rest(of: left, after: cut)
            onClause(cut.clause)
        }
        return left
    }

    /// A take read from a file uses no microphone, so it asks for none; every other take does.
    private static func mayListen(speech: Bool) async -> Bool {
        if scripted != nil || Microphone.scripted != nil { return true }
        return await authorized(speech: speech)
    }

    private static let scripted = ProcessInfo.processInfo.environment["OPENSKYDIVE_VOICE_FILE"]?
        .split(separator: ":").map(String.init)
    static var hasAudioInput: Bool { scripted != nil || Microphone.available }

    private func startSilenceTimer() {
        var last = Date()
        silenceTimer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in Self.logStall(since: last); last = Date()
            Task { @MainActor in
                guard let self else { return }; let quiet = Date().timeIntervalSince(self.lastChange)
                if let heard = self.lastAudio, Date().timeIntervalSince(heard) > 3 {
                    self.end(error: String(ui: "The microphone stopped sending audio"))
                } else if self.latest.isEmpty && !self.keepsOpen && Date().timeIntervalSince(self.lastActivity) > 45 {
                    self.finishNow()
                } else if self.joinsSegments {
                    guard !self.latest.isEmpty else { return }
                    let quiet = Date().timeIntervalSince(self.lastWords)
                    let goesOn = self.spokeUntil.map { (self.began ?? Date()).timeIntervalSince($0) < VoicePause.breath } ?? false
                    let pause = VoicePause.wait(for: self.latest, chosen: self.basePause, goesOn: goesOn)
                    if quiet > min(0.7, pause - 0.2), !self.cutSent {
                        self.cutSent = true
                        self.recognizer?.cut()
                    }
                    // Sound that goes on without new words for long (music, a noisy room) does not hold it forever.
                    let heard = self.sound.known ? Date().timeIntervalSince(self.sound.last) : quiet
                    let others = self.recognizer?.othersTalk == true, silent = others || quiet > self.basePause + 6 ? quiet : heard
                    // Words were spoken that the settled text does not have yet: they come in a moment, or later when the computer is busy ("Open." was sent while "calculator" was still being read, 31 Dec 2026). A noise that is no word holds it only shortly.
                    let until = self.recognizer?.settledUntil, more = !others && self.sound.known && until.map { self.sound.last > $0.addingTimeInterval(0.1) } == true && silent < pause + (self.recognizer?.reading == true ? 4 : 0.6)
                    if !more, Self.deliversNow(segment: self.recognizer?.settled == true ? "" : self.segment, quiet: silent, pause: pause, endpointed: self.endpointed) {
                        Self.logSend(self.latest, quiet: silent, words: quiet)
                        Self.lastSound = Date().addingTimeInterval(-silent)
                        self.flush()
                    }
                } else if !self.streamingUtterances, !self.latest.isEmpty, quiet > VoicePause.wait(for: self.latest, chosen: self.basePause) + (self.keepsOpen ? 0 : 0.3) {
                    self.finishNow()
                }
            }
        }
    }

    /// Ends the take and delivers what was heard. The recognizer gets up to 2 s to send its final text.
    func finishNow() {
        guard let recognizer else { end(error: nil); return }
        guard finalTimer == nil else { return }
        silenceTimer?.invalidate()
        stopAudio()
        recognizer.finish()
        finalTimer = Timer.scheduledTimer(withTimeInterval: keepsOpen ? 4 : 2, repeats: false) { [weak self] _ in
            Task { @MainActor in self?.end(error: nil) }
        }
    }

    /// Ends the take without delivering it.
    func stop() { onEnd = nil; end(error: nil) }

    private func stopAudio() {
        if let mic { Microphone.shared.remove(mic) }
        mic = nil
    }

    private func end(error: String?) {
        silenceTimer?.invalidate()
        silenceTimer = nil
        finalTimer?.invalidate()
        finalTimer = nil
        stopAudio()
        recognizer?.cancel()
        recognizer = nil
        lastAudio = nil
        // A start still waiting for access, and late callbacks of this take, see that it is over.
        generation += 1
        let callback = onEnd
        onEnd = nil
        let heard = joinsSegments ? heardSoFar : latest
        callback?(error == nil ? heard : nil, error)
    }
}
