// Which game is played until when, read from the sentence and the title of the page (src/agent/games/words.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { playFor, playWords } from "../src/agent/games/words.js";
import { MORE_NOT, MORE_PLAYS, NOT_PLAYED, PLAYS } from "./play-variations.js";

for (const [said, title, last, want] of [...PLAYS, ...MORE_PLAYS]) test(`played: ${said}`, () => {
  const p = playFor(said, title, last);
  assert.deepEqual(p && { game: p.game, goal: p.goal }, want);
});
test("a longer request that only speaks of a game is Claude's from its first word on", () => {
  for (const s of ["Now go to Memozor, open the Simon game and repeat the colours until you've got a row of eight right.", "do the aim trainer, then the chimp test", "Now start a new game and try to be faster.", "Start the memory game again, I want to play.",
    "Go to Human Benchmark in Safari and do the number memory test. Get as far as you can, and tell me which level you reached.", "And one more, called Summary, saying how many people have paid."]) assert.equal(playWords(s), null, s);
});
for (const [said, title, last] of [...NOT_PLAYED, ...MORE_NOT]) test(`left to Claude: ${said} (${title.slice(0, 20)})`, () => assert.equal(playFor(said, title, last), null));
