# Voice: acting before the sentence ends, and product words

Two things make a voice command feel slow or wrong: Jarvis waits for the whole sentence, checks it with a
model and plans before anything happens, and names it has never heard ("Mars") come back as common words
("mac"). This page covers how the apps and the service deal with both, and how to measure them.

## Early actions

While a take is heard, the apps post each partial text to `POST /agent/early {take, text}` (macOS
`EarlyVoice.swift`, Windows `EarlyVoice.cs`). The service (`src/agent/early.js`) looks only at the head of the
take: an "open <app>" there (打开相册, 请帮我打开备忘录, open Notes) opens that app at once, in the background as
`open_app` does. Chinese app names map through a small table per platform; other names must match an installed
app exactly (macOS Applications folders), so "打开 Pinterest" opens nothing early when no such app exists.

- **Change of mind.** "打开相册，不对，打开备忘录": once the take says 不对 (or 算了, scratch that, never mind…), the
  service quits the app it opened (never one that was already running) and opens the new target. Esc on a take
  sends `drop` and takes the action back the same way.
- **The rest of the take.** When the take ends, its final text is posted first. The intent check then passes a
  take whose head is the action already taken, with no model call, and the run is told
  `[Already done while the user was speaking: Notes was opened …]`, so the planner goes on with the rest instead
  of opening the app again.
- **Utterances.** Each utterance in voice mode has its own key, so a second sentence is a new command, not a
  change of mind of the first.

## Mars Voice pieces

Mars Voice settles text in pieces that can end mid-word ("打开相册，不对，打" then "开计算器，…"). The relay
(`src/voice/mars-relay.js`) now turns settled text into an utterance only at a sentence end or when the burst is
over; before that the apps get it as partial text. Earlier, each piece was sent as its own command.

## Vocabulary

Both apps add built-in terms after the user's own vocabulary (Settings > Voice): Mars, MarsDataAI, Mars Voice,
Orca, Pinterest, Jarvis and common app names. Doubao gets them as hotwords, Mars Voice as phrases, and the
rewrite as the spelling to use. Users add their own words, and "heard => meant" fixes, in the same table.
`test/vocabulary-builtin.test.js` keeps both apps' lists in step with `bench/asr/vocab.js`.

## Measuring

- `node bench/asr/make.js --out <dir>` speaks `bench/asr/corpus.json` (24 lines with product words) with two
  Chinese and two English macOS voices; `node bench/asr/run.js <dir> --engines mars,x-asr-zh-en,sense-voice,doubao`
  streams each clip in real time and reports product words kept, character error rate and the time from speech
  onset to the first text naming the line's first word. Doubao needs `DOUBAO_API_KEY`.
- `bench/asr/e2e.js` runs a test copy of the macOS app in voice mode on a recording against a service on its own
  port, inside the live-test queue, and reads the service log: `voice: speech began`, `voice: first words`,
  `voice early: opened …`, `agent intent …` and the run's first `tool started`.

Results of 2026-12-21 (macOS, Tingting voice):

| Engine | Before: speech onset to first action | After |
|---|---|---|
| Local X-ASR (streaming partials) | 9.4–17.9 s | 1.7–2.4 s |
| Mars Voice (no partial text) | 10.5–16.1 s | 5.5–7.3 s |
| Windows (ROG), local X-ASR, one push-to-talk take | 10.4–13.1 s | 2.0–2.3 s to start (the open itself takes 0.6–4.4 s there) |

| Recognizer (48 clips, 58 product words) | Words kept before | After |
|---|---|---|
| Mars Voice | 70.7% | 81.0% |
| Doubao streaming ASR 2.0 | 72.4% | 81.0% |
| Local X-ASR / SenseVoice (no vocabulary input) | 43.1% / 27.6% | unchanged |

## Acting while the user is still talking

The macOS app (`SpokenClauses.swift`) sends a request the moment the next one begins: in "go through the contracts and find the ones that
renew and tell me which to cancel first" the first part is sent as soon as "find the" is heard, and each later part joins the task in
progress. It never cuts inside words that are dictated ("make a note saying buy milk and call mum"). Words said during an instant action run
right after it (`RunManager.steer`). A sentence that stops on a word nobody ends with ("…that can") is given 4.5 s, and one that goes on
after a pause is put back together. Nothing is spoken over the user. Measured 2026-12-25 with an 11.6 s request to Claude: the first file
was read 5 s before the last word, the answer came 5 s after it.

A conversation stays open for two minutes after the last word, step or answer, so nobody has to call again after thinking. Words added to a
task reach Claude after 0.25 s (it was 4 s). Same two spoken jobs, 2026-12-25, seconds from the last request to the right answer:

| Claude model | Flights with one tight connection | Double charges in 56 lines |
|---|---|---|
| Sonnet 5.6 (the default here) | 4.5 | 3.9 |
| Haiku 5.5 | 9.0 | 4.9 |
| Opus 5.6 | 4.1 | 9.7 |
| Before (4 s wait) | 6.3 | 5.6 |

## Answering at once without cutting anyone off

Parakeet, Whisper and SenseVoice read whole utterances only, so with them nothing could begin before the speaker had stopped. `src/voice/spoken.js`
reads the utterance so far again about three times a second: the words come live, and at the first quiet they are marked settled. A request
is then sent after 0.3 s of quiet; one that deletes, sends or closes something after 0.9 s; words that ask for nothing yet ("so I am planning a
party"), and words being dictated, after the user's own choice. If the speaker goes on within 1.8 s, the rest joins what was sent.
Measured 2026-12-25 on Parakeet with recordings full of pauses of 0.7 to 1.3 s: sent 0.30 to 0.44 s after the last sound (it was 1.0 to 2.1 s), a short
follow-up question answered 2.0 s after its last word, no sentence lost or left in two.

## Small things, and whose hands are on the Mac

What people say most (scroll, tabs, back, reload, full screen, play or pause, going to an app, pressing a named pop-up) is read by patterns and done
with one key or press (`src/agent/native-tools/in-front.js`). Of sixteen spoken requests of 2026-12-25, four that took 2.3 to 20.8 s need no model now.
While a task runs, the person's first touch holds every press, key, stroke and raised window (`Hands.swift`, `src/hands.js`), and 0.9 s after the last
touch (1.4 s after typing) the task goes on by itself. Hardware events carry no process id, posted ones do, so the agent never takes its own for theirs.
Turning the model's thinking off changed nothing (4.1 to 3.9 s): a step costs about a second, so time is won by fewer steps.
