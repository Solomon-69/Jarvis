// Checks for test/listening.test.js: the name, when the listening starts again, and when a conversation is over.
import Foundation

@main enum Checks {
    static var failed = 0
    static func expect<T: Equatable>(_ got: T, _ want: T, _ what: String) { if got != want { failed += 1; FileHandle.standardError.write(Data("\(what): got \(got), want \(want)\n".utf8)) } }

    static func main() {
        for call in ["Jarvis", "jarvis open Notes", "Hey Jarvis", "Hey, Jarvis. Open Notes", "Um, hey Jarvis", "Et Jarvis", "Play Jarvis", "Ok Jarvis stop", "Salut Jarvis",
                     "so that is what he told me. Jarvis, open Notes", "and then we left hey Jarvis open Notes", "Is it late? Hey Jarvis"] { expect(WakePhrase.calls(in: call), true, call) }
        for talk in ["", "hey there", "open Notes", "I was talking about Jarvis yesterday", "J'avais faim", "a service for you", "the jar is on the table", "okay then", "déjà vu", "He said Jarvis is nice"] {
            expect(WakePhrase.calls(in: talk), false, talk)
        }
        expect(WakePhrase.strip("Jarvis, open Notes"), "open Notes", "bare name")
        expect(WakePhrase.strip("Hey Jarvis open Notes"), "open Notes", "greeting")
        expect(WakePhrase.strip("we left. Hey Jarvis, open Notes", first: true), "open Notes", "words before the call")
        expect(WakePhrase.strip("write hey Jarvis in the note"), "write hey Jarvis in the note", "the name inside a request stays")
        for heard in ["Java's open Safari", "Javas open Safari", "Hey Java\u{2019}s, open Safari", "Jarvi's open Safari"] { expect(WakePhrase.strip(WakePhrase.spelled(heard)), "open Safari", heard) }
        for heard in ["Hey Jivus, open Safari", "Hey Jovis. open Safari", "Okay, Jarviz, open Safari", "Hey Javice open Safari", "Page Arvis, open Safari", "Page Arbus. open Safari", "Hey Jagas, open Safari", "Hey Harvis open Safari", "Paige Jarvis, open Safari"] { expect(WakePhrase.strip(WakePhrase.spelled(heard)), "open Safari", heard) }
        for other in ["Hey James, open Safari", "Hey Joe open Safari", "Okay, just open Safari", "Hi Davis, open Safari", "Jovial people", "He carves wood", "Ask Harvey about it", "Page three, please", "They starve in winter", "Harvis, can you pass the salt", "Arvis is coming for dinner", "Hey Jeeves, open Safari", "Hey, jobs are hard to find", "Hey Jesus", "Hi Jules, open Safari", "Ask Jarvis about it"] { expect(WakePhrase.spelled(other), other, other) }
        expect(WakePhrase.strip(WakePhrase.spelled("Nee, Jarvis.")), "", "only the name")
        expect(WakePhrase.spelled("Open the Java site"), "Open the Java site", "another word")
        expect(WakePhrase.calls(in: "Java's open Safari"), false, "the waiting ear is stricter")
        expect(WakePhrase.stops("Jarvis, stop"), true, "stop")
        for t in ["wait", "Hold on a moment.", "pause", "Hey Jarvis, leave GeoGuessr", "Stop what you’re doing", "attends"] { expect(WakePhrase.halts(t), true, t) }
        for t in ["wait, make it blue", "stop the music", "wait until it has loaded", "no", "pause the video"] { expect(WakePhrase.halts(t), false, t) }
        expect(WakePhrase.endsConversation("thanks Jarvis"), true, "thanks")

        var c = ListeningCheck()
        expect(c.verdict, .off, "off"); c.wanted = true
        expect(c.verdict, .notAllowed, "no permission"); c.allowed = true
        expect(c.verdict, .noMicrophone, "no microphone"); c.hasMicrophone = true
        expect(c.verdict, .open, "ready"); c.isOpen = true; c.opened = 4000
        expect(c.verdict, .listening, "listening")
        c.quiet = 4; expect(c.verdict, .restart("no sound arrives"), "the sound stopped")
        c.failures = 3; c.restarted = 10; expect(c.verdict, .listening, "waits after restarts that did not help")
        c.restarted = 17; expect(c.verdict, .restart("no sound arrives"), "tries again")
        c.failures = 40; c.restarted = 121; expect(c.verdict, .restart("no sound arrives"), "never gives up")
        c = ListeningCheck(wanted: true, allowed: true, hasMicrophone: true, isOpen: true, opened: 4000, quiet: 0, zero: 21)
        expect(c.verdict, .restart("only perfect silence arrives"), "a dead input")
        c.isDeaf = true; c.zero = 0; expect(c.verdict, .noWords, "no recognizer"); c.isDeaf = false; c.zero = 21
        c.opened = 5; expect(c.verdict, .listening, "just opened"); c.locked = true
        expect(c.verdict, .locked, "locked"); c.locked = false; c.isOpen = false
        expect(c.verdict, .open, "unlocked")
        c.failures = 2; c.restarted = 3; expect(c.verdict, .waiting, "a start that failed waits"); c.restarted = 9; expect(c.verdict, .open, "and is tried again")
        c.supported = false; expect(c.verdict, .unsupported, "an older system")

        let t = Date(); var k = ConversationClock(t)
        expect(k.over(t + 100, running: false, speaking: false, talking: false), false, "still open")
        expect(k.over(t + 125, running: false, speaking: false, talking: true), false, "lets a sentence end")
        expect(k.over(t + 140, running: false, speaking: false, talking: true), true, "talk in the room keeps nothing open")
        k.meant(t + 140); expect(k.over(t + 250, running: false, speaking: false, talking: false), false, "a request keeps it open")
        k = ConversationClock(t)
        expect(k.over(t + 1, running: true, speaking: false, talking: false), false, "a task begins")
        expect(k.over(t + 3500, running: true, speaking: true, talking: true), false, "a task may be added to")
        expect(k.over(t + 3617, running: true, speaking: true, talking: true), true, "an hour without a word for it")
        k = ConversationClock(t); _ = k.over(t + 1, running: true, speaking: false, talking: false)
        expect(k.over(t + 119, running: false, speaking: false, talking: false), false, "the task ends")
        expect(k.over(t + 230, running: false, speaking: false, talking: false), false, "and the next request needs no name")
        expect(k.over(t + 300 + 119, running: false, speaking: false, talking: false), true, "five minutes later it does")
        // Another name, and what the recognizers make of it.
        let own = NameSpellings.sort(["zefir", "zefir", "siri", "siri", "siri", "zipper", "elephant", "ze"], name: "Zephyr") { ["zipper", "elephant"].contains($0) }
        expect(own.alike.contains("zefir") && own.greeted == ["zipper"] && !own.alike.contains("siri") && !own.alike.contains("ze"), true, "\(own)")
        expect(NameSpellings.name(in: "Hey Zefir, open Safari", before: "open") ?? "", "zefir", "the name in a line")
        expect(OwnName.clean(" Mister   Blue ") ?? "", "Mister Blue", "two words"); expect(OwnName.clean("a (.*) b") == nil, true, "no signs")
        OwnName.current = own
        for (line, calls) in [("Zephyr, open Notes", true), ("hey zefir open Notes", true), ("Hey zipper, open Notes", true), ("zipper is broken", false), ("Jarvis, open Notes", true), ("the zephyr blows", false)] { expect(WakePhrase.calls(in: line), calls, line) }
        expect(WakePhrase.strip("Hey Zephyr, open Notes"), "open Notes", "stripped")
        expect(WakePhrase.stops("stop, Zephyr") && WakePhrase.endsConversation("thanks Zephyr") && WakePhrase.stops("stop Jarvis"), true, "stopped by its other name")
        OwnName.current = nil
        expect(WakePhrase.calls(in: "Zephyr, open Notes"), false, "forgotten")
        print(failed == 0 ? "all checks passed" : "\(failed) failed")
    }
}
