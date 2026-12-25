# Brains on this Mac

Cielito can download a language model and run it by itself (`src/brains/`): no other app is needed. The welcome page "Choose a brain",
Settings > Model and the Agent menu show the same list. Models come straight from Hugging Face, are checked against a pinned
sha256 (the ones found by search: against the checksum Hugging Face states), and run in llama.cpp's own server on `127.0.0.1`.

- **The suggestion** fits the Mac's memory: at most 38 % of it, so other apps keep theirs. On 16 GB that is Qwen3.5 4B.
- **Search** finds any GGUF model on Hugging Face; the file size that suits this Mac is picked, and the others are in its menu.
- **Asleep** after 20 minutes without work, the model gives its memory back.

## Measured

`node bench/brains/run.js` gives a brain 12 requests as people speak them, with corrections and several steps, on a pretend Mac.
MacBook Air M3, 16 GB, other apps open, 25 December 2026. A fanless Mac slows down under a long test, so single requests are faster.

| Brain | Right | Median | Note |
|---|---|---|---|
| LFM3 1.7B | 5 of 12 | about 12 s | good for one-step requests |
| Qwen3.5 4B | 8 of 12, then volume and weekday fixed in the app | 17.7 s | the suggestion |
| Qwen3.5 9B | 1 of 1, stopped | 82 s | memory was full |

Claude was not measured: it needs its owner's sign-in. The 35B models were not run here (`docs/work/decisions.md`).

## Faster by not asking

- While the user is still speaking, `src/agent/lookahead.js` reads the notes, calendar or folder the words name.
- Opening apps, settings, volume and sums run without any model (`src/agent/instant.js`).
- `notes`, `files`, `calendar`, `document`, `check_dates`, `calculate` and `reminders` do a whole job in one call, also for Claude.

## In the real app

Spoken-style tasks on real Notes and files (own test data), Qwen3.5 4B, the installed app, time from the last word to the answer with
the 0.9 s pause included. Last round, 25 December 2026, on battery and warm:

| Task | First run | Now | Right |
|---|---|---|---|
| Find the trip notes, table in a new document, say which clash | 44.8 s | 19.5 and 31.0 s | 2 of 2 |
| Add up only the travel receipts, add the total to a note | 44.7 s | 17.4 to 33.6 s | 4 of 4 |
| Put the beach photos in a new folder, count the rest | 19.4 s (folder in the wrong place) | 19.6 and 31.8 s | 2 of 2 |

First action after 3 to 12 s. The receipts were right only some of the time until the app itself knew that a dinner is food
(`native-tools/spend-kinds.js`). A receipt whose name says nothing, such as a restaurant's own name, still depends on the model.

What is left is the writing speed of the model on this laptop, 13 to 25 tokens a second; copying ahead (llama.cpp's ngram-mod) did not
help. Skydive's own everyday tasks take about 10 s (`docs/work/skydive-speed.md`), so this brain is two to three times slower. Not
tested: Claude (needs its sign-in), a real voice, Calendar and Reminders in the real apps.
