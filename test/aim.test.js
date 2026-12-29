// Targets on an aim site: the row goes on for as long as they come, wherever they are and however many (29 Dec 2026). The pictures are made up
// (fixtures/chase-checks.swift) and the clock is the test's own: no window, no click on the screen.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rulesOf, withRules } from "../src/rules/index.js";
import { fastStep } from "../src/fast/steps.js";

const hasSwift = () => { try { execFileSync("xcrun", ["swiftc", "--version"], { stdio: "ignore" }); return process.platform === "darwin"; } catch { return false; } };
const opts = { target: async (t) => t, on: async () => {} };
/** A page with `n` targets; the helper's answers, without a helper. `slow`: how many looks in a row find nothing after every tenth. */
function page(n, { slow = 0, news = false } = {}) {
  let hit = 0, empty = 0;
  const seen = [], games = [];
  return { seen, games, get hit() { return hit; }, x: {
    like: async (_a, at, { game } = {}) => { games.push(game); return [at[0] + 24, at[1]]; },
    click: async (_a, at, how) => { hit++; empty = hit % 10 ? 0 : slow; seen.push([at, how]); },
    likeNext: async () => (hit >= n ? { at: null, over: true } : empty-- > 0 ? { at: null } : { at: [hit, hit], new: news && hit === 5 }),
  } };
}
const run = (p, words, step) => withRules(rulesOf([words]), () => fastStep({ x: p.x }, "Safari", { follow: [100, 200], ...step }, opts));

test("10, 100 and 1,000 targets: none is left, whatever number the AI guessed", async () => {
  for (const n of [10, 100, 1000]) for (const step of [{}, { times: 15 }, { times: 30 }]) {
    const p = page(n);
    assert.match(await run(p, "do the aim trainer", step), new RegExp(`^pressed it ${n} times, then another page was there`)); assert.equal(p.hit, n); assert.deepEqual(p.games, [true]);
  }
});

test("a number the user named counts, and boxes that are no game keep theirs", async () => {
  const six = page(100); await run(six, "hit thirty targets", { times: 30 }); assert.equal(six.hit, 30);
  const digits = page(100); await run(digits, "hit 15 targets", { times: 15 }); assert.equal(digits.hit, 15);
  const boxes = page(100); await run(boxes, "tick the first boxes", { times: 6 }); assert.equal(boxes.hit, 6); assert.deepEqual(boxes.games, [false]);
});

test("a pause without targets does not end a game; the point beside the target is put right; a new look goes the full way", async () => {
  const p = page(40, { slow: 3, news: true }); await run(p, "play the aim game", {});
  assert.equal(p.hit, 40); assert.deepEqual(p.seen[0], [[124, 200], {}]); assert.deepEqual(p.seen[4][1], { seen: true }); assert.deepEqual(p.seen[5][1], {}); assert.deepEqual(p.seen[6][1], { seen: true });
});

test("a stop is heard while no target is there", async () => {
  const stop = new AbortController(), p = page(9, {}); p.x.likeNext = async () => { if (p.hit >= 4) stop.abort(); return p.hit >= 4 ? { at: null } : { at: [1, 1] }; };
  await assert.rejects(() => withRules(rulesOf(["hit the targets"]), () => fastStep({ x: p.x }, "Safari", { follow: [1, 1] }, { ...opts, signal: stop.signal })), /interrupted after 4 presses/);
});

test("made-up pages: random places, two pictures, a pause, another look near the end, large and small (native Chase.swift)", { skip: !hasSwift() }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "chase-"));
  try {
    const at = (p) => new URL(p, import.meta.url).pathname, native = (f) => at(`../native/Sources/OSDNativeSupport/${f}.swift`);
    execFileSync("xcrun", ["swiftc", "-O", "-swift-version", "5", "-parse-as-library", "-o", join(dir, "checks"), native("Likeness"), native("Chase"), at("fixtures/chase-checks.swift")], { stdio: "pipe" });
    const out = execFileSync(join(dir, "checks"), { encoding: "utf8", timeout: 120_000 });
    for (const l of out.trim().split("\n")) t.diagnostic(l);
    assert.doesNotMatch(out, /WRONG/, out); assert.equal(out.match(/^right/gm).length, 13);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
