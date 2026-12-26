// The steps that see and press by themselves end at once when they are stopped or the user touches the Mac (src/fast/eyes.js), and reach
// the hands with what they were told to press (src/fast/plan.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { segments } from "../src/fast/plan.js";
import { fastStep } from "../src/fast/steps.js";
import { hands } from "../src/hands.js";

const opts = { target: async () => 7, on: async () => {} }, board = [100, 100, 400, 400];

test("press keeps its meaning in watch, when and each, and is a click everywhere else", () => {
  const { list: [{ steps }] } = segments("Safari", [{ watch: board, press: true, times: 3 }, { when: [1, 2], press: [3, 4] }, { each: board, press: { seen: "A", new: "B" } }, { press: 12 }]);
  assert.deepEqual(steps, [{ watch: board, times: 3, press: true }, { when: [1, 2], press: [3, 4] }, { each: board, press: { seen: "A", new: "B" } }, { click: 12 }]);
});

test("a stop ends the look under way, and nothing is pressed after it", async () => {
  const ctl = new AbortController(), did = []; let end;
  const x = { watch: () => new Promise((r) => { end = r; }), watchStop: async () => { did.push("stopped"); end({ came: true, ms: 1 }); }, click: async () => did.push("click") };
  const p = fastStep({ x }, "Safari", { when: [5, 5] }, { ...opts, signal: ctl.signal }); setTimeout(() => ctl.abort(), 5);
  await assert.rejects(() => p, /interrupted/); assert.deepEqual(did, ["stopped"]);
});

test("a hand on the Mac ends it too, between two presses", async () => {
  const did = [], x = { watch: async () => ({ ms: 1, spots: [[1, 1, 0], [2, 2, 1], [3, 3, 2]] }), click: async (_a, p) => { did.push(p[0]); if (did.length === 2) hands.touches++; } };
  await assert.rejects(() => fastStep({ x }, "Safari", { watch: board, press: true }, opts), /the user used the Mac meanwhile/); assert.deepEqual(did, [1, 2]);
});

test("when looks a name up before it waits, and presses that", async () => {
  const did = [], x = { watch: async () => ({ came: true, ms: 40 }), click: async (_a, t) => did.push(t) };
  await fastStep({ x }, "Safari", { when: [5, 5], press: "Start" }, { ...opts, target: async (t) => { did.push(t); return 9; } }); assert.deepEqual(did, ["Start", 9]);
});
