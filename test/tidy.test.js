// The windows of a task, beside each other (src/agent/tidy.js).
import test from "node:test";
import assert from "node:assert/strict";
import { Tidy, tidyOf } from "../src/agent/tidy.js";

function desk(state) {
  let t = 1_000_000; const calls = [];
  const op = async (name, { apps, placed }) => { calls.push([...apps]); const out = { placed: {}, left: {} }; for (const a of apps) { const s = typeof state[a] === "function" ? state[a](calls.length) : state[a]; if (s) out.left[a] = s; else out.placed[a] = [apps.indexOf(a), 0, 1, 1]; } return out; };
  return { calls, tidy: new Tidy({ op, now: () => t, wait: async (ms) => { t += ms; } }), pass: (ms) => { t += ms; } };
}

test("each new app joins the ones before; the same one again does nothing", async () => {
  const d = desk({}); await d.tidy.opened("Notes"); await d.tidy.opened("Safari"); await d.tidy.opened("Safari");
  assert.deepEqual(d.calls, [["Notes"], ["Notes", "Safari"]]);
});

test("a window that is not there yet is looked for again, for a while only", async () => {
  const d = desk({ Chess: (n) => (n < 4 ? "none" : null) }); await d.tidy.opened("Chess"); assert.equal(d.calls.length, 4); assert.ok(d.tidy.placed.Chess);
  const never = desk({ Chess: "closed" }); await never.tidy.opened("Chess"); assert.ok(never.calls.length < 70); assert.deepEqual(never.tidy.apps, []);
});

test("what the person moved, a full screen and a fixed window are left alone from then on", async () => {
  const d = desk({ Notes: (n) => (n > 1 ? "moved" : null), Calculator: "fixed" });
  await d.tidy.opened("Notes"); await d.tidy.opened("Safari"); await d.tidy.opened("Calculator"); await d.tidy.opened("Notes");
  assert.deepEqual(d.calls.at(-1), ["Safari", "Calculator"]); assert.deepEqual(d.tidy.apps, ["Safari"]);
});

test("after a rest the next app begins a set of its own", async () => {
  const d = desk({}); await d.tidy.opened("Notes"); d.pass(4 * 60_000); await d.tidy.opened("Safari"); assert.deepEqual(d.calls.at(-1), ["Safari"]);
});

test("Jarvis itself is never placed, and without a helper nothing happens", async () => {
  const d = desk({}); await d.tidy.opened("Jarvis"); assert.equal(d.calls.length, 0); assert.equal(tidyOf({}).opened("Notes"), undefined);
});
