// The clock of a round: the best guess is given when the AI is too slow, never without coordinates, never after a stop.
import test from "node:test";
import assert from "node:assert/strict";
import { Clock } from "../src/agent/geoguessr/clock.js";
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
