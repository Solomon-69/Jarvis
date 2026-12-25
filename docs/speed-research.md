# What the research asked for, and where it is

The research of 25 December 2026 ("How Skydive works, and what Jarvis should copy") lists 15 improvements and more techniques in its
sections 1 to 5. Each is here with the file that does it, or with the measured reason it is not done.

## The 15 improvements

| # | Improvement | State | Where |
|---|---|---|---|
| 1 | Time every stage | done | `src/agent/stages.js`, `docs/run-traces.md`; a spoken request also carries `heard_ms` (`SpeechInput.lastSound`) |
| 2 | One Claude session, started at launch and kept | done | `src/channel/claude-hidden.js` |
| 3 | Short prompt, only the tools it needs | done | `src/fast/words.js`, `src/fast/tools.js`, `src/channel/claude-hidden.js` (no user settings, no other servers) |
| 4 | One `act` with a list of steps, stops at the first failure, says what changed | done | `src/fast/plan.js`, `src/fast/view.js` |
| 5 | Simple commands with no model, apps opened while the words are spoken | done | `src/agent/instant.js`, `src/agent/instant-words.js`, `src/agent/early.js`, `src/agent/lookahead.js` (notes, calendar, folders called by name) |
| 6 | No silent wait after the last word | done without a key | `SpeechInput+Pause.swift`: 0.3 s once the words can stand as a request, 0.9 s for what cannot be undone. Holding a key was not chosen: the assistant is hands-free |
| 7 | Wait until the screen stops changing | done | `native/Sources/OSDNative/AXSettle.swift`: looks every 40 ms, goes on after 120 ms of quiet, 1.5 s at most |
| 8 | Short screen text, then only changed rows | done | `src/fast/slim.js`, `src/fast/view.js` |
| 9 | Results confirmed, unsure or did nothing; nothing repeated by itself | done | `src/action-result.js`, `src/fast/plan.js` (`twice`) |
| 10 | Pictures only when words are not enough, 1280 wide | done | `src/fast/plan.js` |
| 11 | A smaller model for easy steps | measured, not used | easy steps take no model at all (row 5); the person chose Sonnet 5.6 on high |
| 12 | A safety gate in code | done | `src/rules/`, `src/secrets/field.js`, `src/quit.js` |
| 13 | Stops when the person touches the mouse | done | `src/hands.js` |
| 14 | Accessibility first, then events to one app | done | `native/Sources/OSDNative/Pointer/`, `native/Sources/OSDNativeSupport/ItemClick.swift` |
| 15 | Fixed routines for save panels and common dialogs | done | `src/fast/steps.js` (`save`), `src/popups/` |

## Techniques of sections 1 to 5

| Technique | State | Where or why |
|---|---|---|
| Fast partial results of the recognizer | done | Parakeet on the Neural Engine, words 0.2 s after the last sound |
| Only harmless things start early | done | `src/agent/early.js` (opens, never consoles), `src/agent/lookahead.js` (reads) |
| Screen read while Claude thinks | done | the first look goes with the request (`src/fast/brief.js`) |
| Old button numbers are refused | done | `native/Sources/OSDNativeSupport/StaleItem.swift`, `src/capture-token.js` |
| Errors that say what to do next | done | `src/action-result.js` (`hint`), `src/fast/plan.js` |
| A word to the model after two single steps | done | `src/fast/plan.js` (`singles`) |
| Press, open, select, confirm in a fixed order | done | `native/Sources/OSDNativeSupport/ItemClick.swift` |
| Proof on the screen or on disk before "done" | done | `src/agent/delegate-verdict.js`, `src/agent/native-tools/readback.js` |
| Skim, then zoom in | done another way | `observe` with `find`, and the maps of `src/maps/` name the control before the first look |
| "Ok" does not cut a reply | done | `SpeechOutput.swift` (`nods`) |
| Apple's echo cancellation while it speaks | not used | it lowers the sound of everything else on the Mac; its own words are taken out of what is heard instead (`src/agent/voicecmd.js`) |
| Clicking and typing before scripts | done | `src/fast/by-hand.js`: menus, buttons and typing go first; a script reads tables and lists, or steps in when the hand failed before it wrote |
| Acts without asking | done | the words of the task are the yes for sending, deleting and buying (`src/rules/judge.js`); passwords and wiping stay refused |
| A condition that must hold twice | not used | the screen is read only once it is at rest (row 7), which gives the same certainty without the second wait |
| Live video into the model | not possible | Claude reads pictures and words, not video |
| One model for hearing and thinking | not used | see below |

## One model that hears and thinks

Claude's API takes words and pictures, no sound, so the brain that decides cannot also hear. Models that do both and run on a Mac are
either too large for 8 GB or far weaker at using tools: a 7B one gives about 18 words a second on an M4 Pro with 48 GB. The wait
between the two parts was removed instead: words are ready 0.2 s after they are spoken, the request goes 0.3 s after the last one,
apps open and folders, notes and calendars are read while the sentence is still being said, and Claude's session is warm.
