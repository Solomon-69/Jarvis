// Which game is played until when, read from the sentence and the title of the page (src/agent/games/words.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { playFor } from "../src/agent/games/words.js";
import { MORE_NOT, MORE_PLAYS, NOT_PLAYED, PLAYS } from "./play-variations.js";

for (const [said, title, last, want] of [...PLAYS, ...MORE_PLAYS]) test(`played: ${said}`, () => {
  const p = playFor(said, title, last);
  assert.deepEqual(p && { game: p.game, goal: p.goal }, want);
});
for (const [said, title, last] of [...NOT_PLAYED, ...MORE_NOT]) test(`left to Claude: ${said} (${title.slice(0, 20)})`, () => assert.equal(playFor(said, title, last), null));
