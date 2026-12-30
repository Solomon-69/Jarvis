// After a crash the keys end at once, and the leg is driven another way (src/games/racing/player.js, ways.js).
import { test } from "node:test"; import assert from "node:assert/strict"; import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { crashed, playLegs } from "../src/games/racing/player.js"; import { openWays } from "../src/games/racing/ways.js";
const expect = Array.from({ length: 61 }, (_, i) => [i * 100, Math.min(200, i * 20)]), keys = { up: "w", left: "a", right: "d", down: "s", reset: "r", restart: "t" };
const leg = (tap, checkpoint) => ({ plan: { up: [0], left: [tap, tap + 50] }, end: 6000, checkpoint, expect }), made = { name: "Toy", keys, legs: [leg(100, 1), leg(200, null)], others: [[], [leg(300, null), leg(400, null)]] };
/** `wall`: the taps whose drive ends at the wall after 1 s. */
function game(wall) {
  let now = 0, begun = 0, tap = 0, first = true, end = null; const ops = [], done = () => !wall.includes(tap);
  const clock = (ms) => `00:${String(Math.floor(ms / 1000)).padStart(2, "0")}.${String(Math.floor(ms) % 1000).padStart(3, "0")}`;
  return { ops, now: () => now, wait: async (ms) => { now += ms; if (end && now - begun > 6400 + (first ? 900 : 60)) { end({ late_us: 50 }); end = null; } await null; },
    x: { op: (op, a) => { if (op === "keyup") { ops.push(["ends", now - begun]); end?.({ cut: true }); end = null; return Promise.resolve(); }
      begun = now; first = a.presses[0].key === "t"; tap = a.presses.find((p) => p.key === "a").at - (first ? 900 : 60); ops.push(["drives", tap]); return new Promise((ok) => { end = ok; }); },
      screenText: async () => { const ms = now - begun - (first ? 900 : 60), bad = !done() && ms > 1000, over = done() && ms > 6000, kmh = bad ? 0 : Math.min(200, Math.max(0, ms) / 5);
        return { text: [{ text: clock(over && !first ? 20000 : now % 60000), height: 30 }, { text: `${over ? (first ? 1 : 2) : first ? 0 : 1}/2` }, { text: `${Math.round(kmh)} km/h` }] }; } } };
}
test("a crash is seen from the speed; nothing to compare is no crash", () => {
  assert.equal(crashed(0, 1000, expect), true); assert.equal(crashed(200, 1000, expect), false); assert.equal(crashed(0, 100, expect), false); assert.equal(crashed(90, 2000, expect), true);
  assert.equal(crashed(null, 1000, expect), null); assert.equal(crashed(0, 1000, undefined), null);
});
test("the keys end within half a second after the wall, and the next drive goes another way", async () => {
  const g = game([200]), r = await playLegs(g.x, "Safari", made, { wait: g.wait, now: g.now });
  assert.deepEqual([r.finished, r.legs, r.crashes], [true, [1, 2], 1]); assert.deepEqual(g.ops.filter(([o]) => o === "drives").map(([, t]) => t), [100, 200, 300]);
  const at = g.ops.find(([o, t]) => o === "ends" && t < 3000)[1]; assert.ok(at > 1000 && at < 1600, String(at));
});
test("the way that arrived last time is taken first the next time; a broken memory is an empty one", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "ways-")), "ways.json"); writeFileSync(file, "{"); 
  const a = game([200, 300]); await playLegs(a.x, "Safari", made, { wait: a.wait, now: a.now, memo: openWays(file, made) });
  const b = game([200, 300]), r = await playLegs(b.x, "Safari", made, { wait: b.wait, now: b.now, memo: openWays(file, made) });
  assert.deepEqual([r.legs, r.crashes], [[1, 1], 0]); assert.deepEqual(b.ops.filter(([o]) => o === "drives").map(([, t]) => t), [100, 400]);
});
