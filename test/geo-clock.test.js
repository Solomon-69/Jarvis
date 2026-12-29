// The clock of a round: the best guess is given when the AI is too slow, never without coordinates, never after a stop.
import test from "node:test";
import assert from "node:assert/strict";
import { Clock, guessNow, placeIn } from "../src/agent/geoguessr/clock.js";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("time up: the best guess is given once, and the next step hears of it", async () => {
  const c = new Clock({ limit: 60 }), given = [];
  c.round(); assert.equal(await c.begin([48.1, 2.2]), null);
  c.end({ over: () => false, give: async (pin) => { given.push(pin); return { text: "ok: 4,000 points. Next round.", round: true }; } });
  await wait(200); assert.deepEqual(given, [[48.1, 2.2]]);
  const r = await c.begin([1, 1]); assert.match(r.text, /time of the round was up/); assert.equal(c.best, null, "a new round has no guess yet"); assert.ok(c.from > 0);
});
test("no coordinates, a stop, an end: nothing is given", async () => {
  for (const [best, over] of [[undefined, false], [["", ""], false], [[5, 5], true]]) {
    const c = new Clock({ limit: 40 }); let n = 0; c.round(); await c.begin(best); c.end({ over: () => over, give: async () => { n++; return { text: "ok" }; } });
    await wait(160); clearTimeout(c.timer); assert.equal(n, 0);
  }
});
test("5,000 every time leaves more time", async () => { const c = new Clock({ limit: 30 }); let n = 0; c.round(); await c.begin([1, 1]); c.end({ slow: true, over: () => false, give: async () => { n++; return { text: "ok" }; } }); await wait(120); clearTimeout(c.timer); assert.equal(n, 0); });

test("no guess by the AI: the one who talks is asked, and its place is given", async () => {
  const c = new Clock({ limit: 100 }), given = [], shown = [{ data: "a" }]; let asked = 0;
  c.round(shown); await c.begin();
  c.end({ over: () => false, ask: async (p) => { asked++; assert.equal(p, shown); return [10, 20]; }, give: async (pin) => { given.push(pin); return { text: "ok: 3,000 points.", round: false }; } });
  await wait(300); assert.equal(asked, 1); assert.deepEqual(given, [[10, 20]]);
});
test("\"guess\" gives the best guess at once, asks for one when there is none, and does nothing without a round", async () => {
  for (const best of [[1, 2], undefined]) {
    const c = new Clock(), given = [];
    assert.equal(c.hurry(), false);
    c.round(); await c.begin(best);
    c.end({ over: () => false, ask: async () => [3, 4], give: async (pin) => { given.push(pin); return { text: "ok: 1 point" }; } });
    assert.equal(c.hurry(), true); await wait(20);
    assert.deepEqual(given, [best ?? [3, 4]]);
    assert.match((await c.begin()).text, /the user said "guess"/); assert.equal(c.from, 0);
  }
});
test("said while a step is at work, it counts after the step; a guess given by the AI ends the round's clock", async () => {
  const c = new Clock(), given = []; c.round(); await c.begin([1, 2]); assert.equal(c.hurry(), true);
  const how = { over: () => false, give: async (pin) => { given.push(pin); return { text: "ok" }; } };
  c.done(); c.end(how); await wait(80); assert.equal(given.length, 0);
});
test("words and places", () => {
  for (const t of ["guess", "Guess now!", "Jarvis, just guess", "make a guess", "take your best guess", "hurry up"]) assert.equal(guessNow(t), true, t);
  for (const t of ["guess Peru", "I guess so", "what's your guess?", "guess the number", ""]) assert.equal(guessNow(t), false, t);
  assert.deepEqual(placeIn("-33.45, 151.2"), [-33.45, 151.2]); assert.equal(placeIn("WORK"), null); assert.equal(placeIn("120, 5"), null);
});
