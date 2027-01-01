// The play styles: said before or during a game, alone or combined.
import test from "node:test";
import assert from "node:assert/strict";
import { applyStyle, freshStyle, styleIn, styleOf, styleSaid } from "../src/agent/geoguessr/styles.js";
import { isExact } from "../src/agent/geoguessr/exact.js";

test("each style by its words, alone or with a game", () => {
  const got = (w) => { const s = styleIn(w); return s && [s.set.fast ?? null, s.set.explain ?? null, s.exact, s.only]; };
  assert.deepEqual(got("play fast"), [true, null, false, true]); assert.deepEqual(got("Can you play faster please?"), [true, null, false, true]);
  assert.deepEqual(got("play normally"), [false, false, false, true]); assert.deepEqual(got("explain as you go"), [null, true, null, true]);
  assert.deepEqual(got("stop explaining"), [null, false, null, true]); assert.deepEqual(got("get 5k every time"), [false, null, true, true]);
  assert.deepEqual(got("Get 5k every time and explain as you go"), [false, true, true, true]);
  assert.deepEqual(got("play fast and look at the sign on the left"), [true, null, false, false]);
  for (const w of ["zoom into that sign", "why did you guess there?", "what does it say?", "play GeoGuessr", "how fast can you play?"]) assert.equal(styleIn(w), null, w);
});

test("a change stays for the game, the last one counts, and a new game begins the usual way", () => {
  const x = {};
  freshStyle(x, "Play GeoGuessr and explain as you go"); assert.deepEqual([styleOf(x), isExact(x)], [{ fast: false, explain: true }, false]);
  applyStyle(x, styleIn("get 5k")); assert.deepEqual([styleOf(x), isExact(x)], [{ fast: false, explain: true }, true]);
  applyStyle(x, styleIn("play fast")); assert.deepEqual([styleOf(x), isExact(x)], [{ fast: true, explain: true }, false]);
  freshStyle(x, "play geoguessr"); assert.deepEqual([styleOf(x), isExact(x)], [{ fast: false, explain: false }, false]);
  assert.equal(styleSaid(styleIn("play normally")), "Playing normally."); assert.equal(styleSaid(styleIn("get 5k and explain as you go")), "Going for 5,000. I'll explain as I go.");
});

test("No Move and NMPZ are rules of the game, kept by the hands", () => {
  const still = (w) => styleIn(w)?.set.still;
  for (const w of ["Play GeoGuessr, no moving", "play geoguessr no move", "Play GeoGuessr without moving", "play a no-move game of geoguessr", "play geoguessr but don't move"]) assert.equal(still(w), "move", w);
  for (const w of ["play geoguessr nmpz", "Play GeoGuessr without moving, panning or zooming", "play geoguessr, no moving, no panning, no zooming", "play GeoGuessr without moving or turning around"]) assert.equal(still(w), "all", w);
  for (const w of ["play geoguessr", "play geoguessr and get 5k", "play geoguessr fast", "play the moving map in geoguessr"]) assert.ok(!still(w), w);
  assert.equal(still("you can move again"), false);
});

test("a style said as a correction, with the small words of speech, is still only a style", () => { // "No, play it fast, and stop explaining." ended the game and began again, 20 s lost (1 Jan 2027)
  for (const w of ["No, play it fast, and stop explaining.", "Uh, no wait, play faster", "Actually, don't move", "Oh sorry, I mean play normally"]) assert.equal(styleIn(w)?.only, true, w);
  for (const w of ["No, stop, play fast in Chess", "play it fast and then open Notes"]) assert.notEqual(styleIn(w)?.only, true, w);
});
