# Decisions

Each important choice, who weighed it and why. Newest last.

## The big shrunk model is not for this Mac (25 December 2026)
Qwen4 35B at 2 bits needs 12 GB of memory beside everything else and 23 GB of disk. Published tests on 16 GB Macs: 4 % memory left
and about 4 GB swapped (gear-report.com, M4 Air), swap up to 9.6 GB (dev.to, M1 Pro), first word after 1.1 to 3.0 s, 17 to 29
tokens a second. Solomon wants practically instant answers with other apps open. Decision: the download was stopped; the app offers
this model only to Macs with 32 GB or more. Harder requests go to the person's own Claude, kept warm. Not measured here.

## Council, 25 December 2026: thinking, hearing, speaking
Three advisors (Red Team, First Principles, Executor), one round, with the numbers measured on Solomon's Mac.
1. **Thinking: the person's own Claude first.** A brain on this Mac is offered as the one that works without internet, and is
   slower. All three agreed; none wanted the shrunk 35B model on a 16 GB Mac. Changes made because of it: the suggestion on 16 GB is
   Qwen3.5 4B, not 9B (82 s on one task when memory filled); the 35B is offered from 32 GB. Would change the decision: Claude's
   median above 8 to 10 s, or a local brain that gets 10 of 12 right in under 10 s.
2. **Hearing: Apple's dictation on this Mac stays the default.** No download, 137 ms, no wrong words on 24 clean clips; Parakeet v3 is
   1 to 3 points better on published messy speech, too little for a 600 MB download by default. Red Team feared a request
   cut in half: the short wait became 0.9 s instead of 0.7 s, only when the words can stand as a request.
   Not tested: Solomon's real voice.
3. **Speaking: Supertonic 3, after one 129 MB download, with the Mac's own voices until then.** 0.27 s for a line. Dissent: Red Team and
   Executor worry about the microphone hearing the app's own voice; the echo filter that was already there covers it, in tests only.

## The app checks what a small brain adds up (25 December 2026)
Qwen3.5 4B called a dinner "travel" and stood by it when asked again, so a wrong total reached the note. Better wording did not cure it.
Decision, by the working session and not the council: the app knows plain words (dinner is food, train is travel), leaves the wrong
kind out and says what it left out. Result: 4 of 4 right, 17 to 34 s.
