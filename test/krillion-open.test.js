// "Open Krillion" opens the game at once, however it is said and heard, and means to play it; other words about it open nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { beginKrillion, wantsKrillion } from "../src/agent/krillion-open.js";
import { fetchAhead } from "../src/agent/native-tools/krillion.js";

test("wishes to play", () => {
  for (const t of ["Open Krillion", "Play One in a Krillion", "play one in a million", "Hey Jarvis, start crillion please", "let's do today's Krillion", "Krillion", "can you play Krillian for me?", "open krillion.io"]) assert.equal(wantsKrillion(t), true, t);
  for (const t of ["what's the One in a Krillion answer for this?", "close Krillion", "remind me to play Krillion tomorrow", "how does Krillion work", "open Notes", "open the settings", "play some music"]) assert.equal(wantsKrillion(t), false, t);
});

test("the site opens once, the answers are fetched beside it, and to open is to play", () => {
  const went = []; let ahead = 0;
  const rt = { executor: { go: async () => true } }, how = { go: async ({ url }) => { went.push(url); return { text: "ok" }; }, ahead: () => { ahead++; } };
  assert.match(beginKrillion(rt, "Open Krillion.", how).instruction, /^Open Krillion, and play today's game/);
  assert.equal(beginKrillion(rt, "Play Krillion", how).instruction, "Play Krillion");
  assert.deepEqual([went, ahead], [["https://krillion.io/"], 2]);
  assert.equal(beginKrillion(rt, "What is the One in a Krillion answer for this?", how), null); assert.equal(ahead, 3);
  assert.equal(beginKrillion(rt, "open Safari", how), null); assert.equal(ahead, 3);
});

test("answers are fetched once; a failure is tried again", async () => {
  let n = 0; const fetch = async () => (++n === 1 ? "error: none" : "ok: list");
  assert.match(await fetchAhead({ fetch }), /^error/); assert.match(await fetchAhead({ fetch }), /^ok/); assert.match(await fetchAhead({ fetch }), /^ok/); assert.equal(n, 2);
});
