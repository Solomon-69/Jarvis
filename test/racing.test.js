import assert from "node:assert/strict";
import test from "node:test";
import { drive } from "../src/games/racing/drive.js";
import { improve } from "../src/games/racing/improve.js";
import { playLegs, playOnce } from "../src/games/racing/player.js";
import { readRecording, writeRecording } from "../src/games/racing/polytrack/recording.js";
import { refuse } from "../src/games/racing/polytrack/study.js";
import { judge, readHud } from "../src/games/racing/reader.js";
import { changes, dice, fromPresses, shaken, tidy, toPresses } from "../src/games/racing/schedule.js";
import { lineOf, search, searchLegs } from "../src/games/racing/search.js";
import { guided, road, toyCar } from "../src/games/racing/toy.js";

const NAMES = { up: "w", left: "a", right: "d", reset: "r" };

test("a plan becomes presses for the helper and comes back the same", () => {
  const plan = { up: [0, 900], left: [200, 240, 500, 620] };
  assert.deepEqual(toPresses(plan, NAMES, 1000), [{ key: "w", at: 0, ms: 900 }, { key: "a", at: 200, ms: 40 }, { key: "a", at: 500, ms: 120 }]);
  assert.deepEqual(fromPresses(toPresses(plan, NAMES, 1000), NAMES), plan);
  assert.equal(toPresses({ up: [100] }, NAMES, 5000)[0].ms, 6400); // still down at the end: it rolls over the line
  assert.deepEqual(tidy({ left: [50, 10, 50], right: [] }), { left: [10] }); // up and down at one moment is nothing
});

test("keys that come late keep their order, and the first one starts the clock", () => {
  const plan = { left: [0, 30], up: [200, 210, 211] };
  for (let n = 1; n < 50; n++) {
    const s = shaken(plan, 8, dice(n), { clock: 17 });
    assert.equal(s.left[0], 0);
    assert.ok(s.up[0] < s.up[1] && s.up[1] < s.up[2]);
    assert.ok(s.up[0] >= 183 && s.up[0] <= 208);
  }
});

test("the same key times give the same drive, and a copy of the state goes on exactly", () => {
  const points = road(), car = toyCar(points), start = car.save(), plan = guided(car, points);
  const a = drive(car, plan, { from: start }), b = drive(car, plan, { from: start });
  assert.ok(a.finish > 0);
  assert.deepEqual(a, b);
  drive(car, plan, { from: start, limit: 9000 });
  const half = car.saveSmall();
  drive(car, { up: [0] }, { from: start, limit: 3000 });
  assert.equal(drive(car, plan, { from: half, begin: 9000 }).finish, a.finish);
});

test("a copied run fails when keys come a little late; a plan in legs arrives every time and is faster", async () => {
  const points = road(), car = toyCar(points, [100, 200, 300]), start = car.save(), known = guided(car, points);
  const often = (plan) => { const random = dice(5); let n = 0; for (let i = 0; i < 20; i++) if (drive(car, shaken(plan, 6, random, { clock: 17 }), { from: start, limit: 90_000 }).finish) n++; return n; };
  const line = lineOf(car, known, { from: start, limit: 90_000 }), r = await searchLegs(car, line, { start, beam: 6, crew: 3, settle: 60 });
  assert.ok(often(known) < 10);
  assert.ok(r.arrived);
  assert.equal(r.plan.reset.length, 6); // back to each of the three checkpoints
  assert.ok(often(r.plan) >= 19);
  assert.ok(drive(car, r.plan, { from: start, limit: 90_000 }).finish < line.at(-1).ms);
});

test("no plan when the goal is out of reach, and it says how far it came", async () => {
  const points = road(), car = toyCar(points), start = car.save(), line = lineOf(car, guided(car, points), { from: start, limit: 90_000 });
  const r = await search(car, line, { start, beam: 2, crew: 2, limit: 1500 });
  assert.equal(r.plan, null);
  assert.ok(r.reached[0] > 500 && r.reached[0] < 4000);
});

test("without the physics it gets further from try to try", async () => {
  const points = road(), car = toyCar(points), start = car.save();
  const run = async (plan) => { const e = drive(car, plan, { from: start, limit: 60_000, every: 50, look: (s) => !s.out }); return { finished: !!e.finish, ms: e.finish ?? e.ms, lostAt: e.ms, progress: car.state().at }; };
  const first = await run({ up: [0] }), r = await improve(run, { up: [0] }, { tries: 300, seed: 1 });
  assert.ok(r.best.progress > first.progress * 3, `${first.progress} to ${r.best.progress}`);
  assert.equal((await run(r.plan)).progress, r.best.progress);
});

test("PolyTrack's own way to write a run down", () => {
  const run = { up: [0, 9353, 9537], right: [212, 235], down: [9336, 9546], left: [], reset: [70_000, 70_060] };
  assert.deepEqual(readRecording(writeRecording(run)), run);
});

test("nothing is sent up to the lists of best times", () => {
  assert.equal(refuse({ url: "https://vps.kodub.com/v6/leaderboard", method: "POST" }), true);
  assert.equal(refuse({ url: "https://vps.kodub.com/v6/leaderboard?skip=0", method: "GET" }), false);
  assert.equal(refuse({ url: "https://app-polytrack.kodub.com/0.6.3/main.bundle.js", method: "GET" }), false);
});

test("the numbers on the picture, as the Mac reads them", () => { // both lists read by Apple Vision from pictures of the game, 29 Dec 2026
  const line = (text, height) => ({ text, x: 0, y: 0, width: 10, height });
  assert.deepEqual(readHud([line("Record", 18), line("0/3", 29), line("Current", 18), line("00:00. 000", 29), line("1 km/h", 30)]), { ms: 0, checkpoint: 0, of: 3, kmh: 1 });
  assert.deepEqual(readHud([line("0/3", 30), line("00:03.700", 33), line("00:22.123", 20), line("178 km/t", 26)]), { ms: 3700, checkpoint: 0, of: 3, kmh: 178 });
  assert.deepEqual(readHud([line("Summer 1", 18)]), { ms: null, checkpoint: null, of: null, kmh: null });
});

test("where a drive left its plan", () => {
  const expect = Array.from({ length: 200 }, (_, i) => ({ ms: i * 50, checkpoint: i >= 100 ? 1 : 0, kmh: Math.min(180, i * 3) }));
  const seen = (f) => Array.from({ length: 40 }, (_, i) => ({ ms: i * 250, of: 1, ...f(i * 250) }));
  const as = (ms) => ({ checkpoint: ms >= 5000 ? 1 : 0, kmh: Math.min(180, ms / 50 * 3) });
  assert.equal(judge(seen(as), expect).lostAt, null);
  assert.equal(judge(seen((ms) => (ms < 4000 ? as(ms) : { checkpoint: 0, kmh: 0 })), expect).lostAt, 4000);
  assert.equal(judge(seen((ms) => (ms === 4000 ? { checkpoint: 0, kmh: 18 } : as(ms))), expect).lostAt, null); // one digit misread
  const end = { ms: 9800, of: 1, checkpoint: 1, kmh: 100 };
  assert.deepEqual(judge([...seen(as), end, end, end], expect), { finished: true, ms: 9800, checkpoint: 1, lostAt: null });
});

test("one drive in the window: one request with all keys, and the picture read beside it", async () => {
  let clock = 0;
  const asked = [], x = {
    op: (op, a) => { asked.push([op, a]); return new Promise((ok) => { const t = setInterval(() => { if (clock > 6500) { clearInterval(t); ok({ late_us: 300 }); } }, 1); }); },
    screenText: async () => { const ms = Math.min(5000, clock - 900); return { text: [{ text: `00:0${Math.floor(ms / 1000)}.${String(ms % 1000).padStart(3, "0")}`, height: 30 }, { text: ms >= 5000 ? "2/2" : "0/2", height: 30 }, { text: "50 km/h", height: 30 }] }; },
  };
  const made = { plan: { left: [0, 30], up: [200] }, keys: { up: "w", left: "a", restart: "t" }, end: 5000, expect: [{ ms: 0, checkpoint: 0, kmh: 50 }, { ms: 5000, checkpoint: 2, kmh: 50 }] };
  const r = await playOnce(x, "Safari", made, { now: () => clock, wait: async (ms) => { clock += ms; await new Promise((ok) => setTimeout(ok, 2)); } });
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0][1].presses[0], { key: "t", at: 0, ms: 60 });
  assert.deepEqual(asked[0][1].presses[1], { key: "a", at: 900, ms: 30 });
  assert.equal(r.finished, true);
  assert.equal(r.ms, 5000);
  assert.equal(r.late_us, 300);
});

test("leg by leg: a leg that went wrong is driven again from its checkpoint, until the finish", async () => {
  const points = road(), car = toyCar(points, [100, 200, 300]), start = car.save(), line = lineOf(car, guided(car, points), { from: start, limit: 90_000 });
  const { legs } = await searchLegs(car, line, { start, beam: 6, crew: 3, settle: 60 }), random = dice(3), clock = (ms) => `0:${String(Math.floor(ms / 1000)).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
  const pass = (ms, on = {}) => { for (let i = 0; i < ms; i++) car.step(on); };
  let calls = 0, time = 0;
  const x = {
    op: async (_, { presses }) => {
      calls++;
      const spoiled = calls === 2, on = {}, beats = presses.flatMap((p) => [[p.at, p.key, true], [p.at + p.ms, p.key, false]].map(([t, k, d]) => [t + (k === "t" || k === "r" ? 0 : random() * 6), k, d])).sort((a, b) => a[0] - b[0]);
      for (const [i, [t, key, down]] of beats.entries()) {
        if (key === "t") { if (down) { car.load(start); } } else on[{ w: "up", a: "left", d: "right", s: "down", r: "reset" }[key]] = down && !(spoiled && key !== "r" && key !== "w"); // the second drive gets no steering
        pass(Math.round((beats[i + 1]?.[0] ?? t) - t), on);
      }
      return { late_us: 200 };
    },
    screenText: async () => { const s = car.state(); return { text: [{ text: clock(s.finish ?? s.ms), height: 30 }, { text: `${s.checkpoint}/3`, height: 30 }] }; },
  };
  const r = await playLegs(x, "Safari", { legs, keys: { up: "w", left: "a", right: "d", down: "s", reset: "r", restart: "t" } }, { wait: async (ms) => { time += ms; pass(ms); }, now: () => time });
  assert.equal(r.finished, true);
  assert.deepEqual(r.legs, [1, 2, 1, 1]);
  assert.equal(r.checkpoint, 3);
});

test("the numbers as the Mac writes them down: one sign for a fraction, a flag before the count", () => {
  assert.equal(readHud([{ text: "• 0/⅓", height: 10 }]).of, 3);
  assert.deepEqual([readHud([{ text: "1• 0/3" }]).checkpoint, readHud([{ text: "⅔" }]).checkpoint, readHud([{ text: "⅓" }]).of], [0, 2, 3]);
});

test("two readings of one picture that differ are not believed", () => {
  const h = readHud([{ text: "2/3", height: 9 }, { text: "3/3", height: 9 }, { text: "00:21.600", height: 30 }]);
  assert.deepEqual([h.checkpoint, h.of, h.ms], [null, null, 21600]);
});

test("the slanted zero and the Cyrillic three", () => {
  for (const t of ["ll/3", "/• ll/3", "D/3", "0/з", "1• 0/3"]) { const h = readHud([{ text: t, height: 9 }]); assert.deepEqual([h.checkpoint, h.of], [0, 3], t); }
  assert.equal(readHud([{ text: "D km/h" }]).kmh, 0); assert.equal(readHud([{ text: "Hull/3" }]).of, null);
});
