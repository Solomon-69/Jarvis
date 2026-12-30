// The race from the start after every mistake (src/games/racing/clean.js), on a game that is only a clock and a speed.
import { test } from "node:test"; import assert from "node:assert/strict";
import { fits, playClean } from "../src/games/racing/clean.js";
const expect = Array.from({ length: 41 }, (_, i) => ({ ms: i * 50, checkpoint: i < 20 ? 0 : 1, kmh: i * 5 }));
const made = { plan: { up: [0], left: [500, 700] }, keys: { up: "w", left: "a", right: "d", down: "s", restart: "t" }, end: 2000, expect };
/** A drive that leaves the plan at `lost[n]` ms (null: never); the time runs by itself. */
function game(lost) {
  let now = 0, begun = 0, n = -1, end = null; const ops = [];
  const text = (t) => [{ text: t }], clock = (ms) => `0${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
  return { ops, now: () => now, wait: async (ms) => { now += ms; if (end && now - begun > 2600) end({ late_us: 90 }); await null; },
    x: { op: (op) => { ops.push([op, now - begun]); if (op === "keyup") { end?.({ cut: true }); return Promise.resolve(); } n++; begun = now; return new Promise((ok) => { end = ok; }); },
      screenText: async () => { const ms = Math.max(0, Math.min(2000, now - begun - 590)), bad = lost[n] != null && ms > lost[n]; return { text: [...text(clock(ms)), ...text(`${ms >= 1000 && !bad ? 1 : 0}/1`), ...text(`${bad ? 3 : Math.round(ms / 10)} km/h`)] }; } } };
}
test("a mistake ends the keys at once and the race starts again; only the clean run arrives", async () => {
  const g = game([400, 900, null]), r = await playClean(g.x, "Safari", made, { wait: g.wait, now: g.now });
  assert.deepEqual([r.finished, r.ms, r.tries, r.lost.length], [true, 2000, 3, 2]);
  const ends = g.ops.filter(([op]) => op === "keyup").map(([, at]) => at); assert.ok(ends[0] < 1300 && ends[1] < 1800, ends.join()); // not after the 2.6 s of the whole list
});
test("no clean run within the limit is said as it is", async () => {
  const g = game([300, 300, 300, 300, 300]), r = await playClean(g.x, "Safari", made, { wait: g.wait, now: g.now, tries: 4 }); assert.deepEqual([r.finished, r.ms, r.tries], [false, null, 4]);
});
test("a speed fits when it stands in the plan within a picture or two", () => {
  assert.ok(fits({ ms: 1000, kmh: 100, checkpoint: 1 }, expect)); assert.ok(fits({ ms: 1020, kmh: 100, checkpoint: 1 }, expect));
  assert.ok(!fits({ ms: 1000, kmh: 60, checkpoint: 1 }, expect)); assert.ok(!fits({ ms: 1900, kmh: 190, checkpoint: 0 }, expect)); assert.ok(fits({ ms: 1000, kmh: null, checkpoint: null }, expect));
});
