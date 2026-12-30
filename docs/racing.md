# Racing games without the AI between two keys

PolyTrack first. All key presses with their times are worked out before the start; the helper presses them; the picture only says after each leg whether the checkpoint was reached. Code: `src/games/racing/`, command: `tools/racing/race.mjs`, tests: `test/racing.test.js`.

## Try it on the screen

1. In Safari, in front: `https://www.kodub.com/apps/polytrack`, sound off, track **Summer 1** open, car at the start, game clicked once. **Summer 1 is the only track with a plan so far.** The plan lies in `~/Library/Caches/Jarvis/racing/polytrack/<version>/plans/` on this Mac.
2. Does the reader see the numbers? Expected: the clock, `checkpoint: 0, of: 3`, a speed.
   ```
   cd /Volumes/Extreme2pro/Jarvis/wt-c
   node tools/racing/race.mjs read --app Safari
   ```
3. Drive, to the last checkpoint (nothing goes on a public list):
   ```
   node tools/racing/race.mjs play "Summer 1" --app Safari --legs yes
   ```
   It says for each leg "reached" or "again". A leg that fails starts again by itself from its checkpoint, up to 12 times.
4. To the finish: the same with `--finish yes`; in Jarvis by words: "finish the race in PolyTrack". The first time it says what that means and asks for a name (`race-name.js`), then it finishes every race on that Mac; there is no setting. **PolyTrack sends every finished run to its public list by itself**, under the name set in the game. The game's terms forbid "using unauthorized software to gain an unfair advantage"; they name removal from the list and blocking of the address as results.

The helper presses keys only in the app in front. The helper that is installed wakes 2 to 6 ms late for each key; the one built from this branch is exact (below). Build it for a fair trial.

## Without a window

```
node tools/racing/race.mjs rehearse "Summer 1" --legs yes --tries 3     the real page, muted, nothing is sent up
node tools/racing/race.mjs learn "Summer 2"                             a new track: about 8 minutes, three threads at low priority; goes on where it stopped
```

`learn` and `rehearse` need the browser without a window that lies in `~/Library/Caches/ms-playwright`.

## What was found (29 and 30 December 2026)

- `late` in a search has to be 2 or more: with 1 every key is late by the same millisecond, and the plan found falls apart as soon as the keys are uneven (0 of 30).
- The game reckons 1000 fixed steps a second. The same key times give the same run: the best runs of the public list, driven again in Node with the game's own physics, end to the millisecond (Summer 1: 22.123, 22.223, 22.236 s; Summer 2: 15.178, 15.204, 15.218 s). 22 s of driving take 0.3 s.
- Copying a record exactly does not work from outside: with keys only up to 1 ms late, 0 of 12 runs arrived, for each of the six records.
- On the page the keys arrive 9 to 18 ms early against the first key (the clock starts with the next picture), but eight of ten within 2 to 6 ms of each other (three runs). So a plan starts the clock with a short turn of the wheels while the car stands.
- `R` puts the car back at the checkpoint, always in the same place and standing still. That wipes out all that has added up. So a plan has a leg for each checkpoint.
- **On the real page, without a window: 5 of 5 rehearsals that ran to the end arrived** (32.5, 42.2, 42.8, 65.1 and 93.2 s; best on the list 22.1 s). Drives for the four legs: 1,1,1,1 / 1,2,1,1 / 1,1,2,1 / 1,2,2,2 / 1,5,2,2. One more was cut off by a time limit of 90 s.
- All legs in one go, without a look: 3 of 40 in practice with keys up to 3 ms late, so use `--legs yes`.
- Waiting for a key (the same loop as in the helper, measured by itself): before 2.4 ms late in the middle and 6.3 to 7.5 ms at worst; now 0.0 and 0.3 ms. Not measured in Safari.

## Other racing games

`improve.js` goes from try to try without knowing the physics: it keeps the best plan and changes it shortly before the place where the car left the road (`reader.js` finds that place by clock, checkpoint and speed). On the small made-up track it came from 28 m (gas only) to 240 to 274 m of 420 in 400 tries: it learns, slowly, and has not been tried on a real game. Where a game has a checkpoint key, use legs.

## By words

"Play PolyTrack" (`src/agent/native-tools/race.js`): opens the game, waits for the start line and drives Summer 1 to the last checkpoint, without the AI. A leg that failed is driven with the second plan the next time. Two plans lie in `src/games/racing/plans/`.

## Not done

- Not seen on the screen: Safari's own delay, the reading of the numbers in Safari, `hold` and the reading of the picture at the same time.
- Only official track Summer 1 has a plan. Summer 2 is read, not yet searched.
