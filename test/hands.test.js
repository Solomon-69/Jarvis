// The person comes first (src/hands.js), and a drawing goes on where it was (src/executor/pen.js).
import test from "node:test";
import assert from "node:assert/strict";
import { Hands } from "../src/hands.js";
import { nextLines } from "../src/executor/pen.js";
import { Stage } from "../src/agent/stage.js";
import { NativeExecutor } from "../src/executor/native.js";
import { hands } from "../src/hands.js";

test("a step waits while the person uses the Mac and goes on by itself when they let go", async () => {
  const h = new Hands(); assert.equal(await h.free(), 0);
  h.set({ on: true }); let went = false; const p = h.free().then(() => { went = true; });
  await new Promise((r) => setTimeout(r, 30)); assert.equal(went, false);
  h.set({ on: false }); await p; assert.equal(went, true);
});

test("a small thing just asked for does not wait", async () => {
  let t = 10000; const h = new Hands({ now: () => t }); h.set({ on: true }); h.grace(); assert.equal(await h.free(), 0); t += 2600; assert.equal(h.busy, true);
});

test("a stop ends the wait, and an app that has gone holds nothing", async () => {
  const h = new Hands(), c = new AbortController(); h.set({ on: true }); const p = h.free(c.signal); c.abort(new Error("stopped")); await assert.rejects(p, /stopped/);
  let t = 0; const g = new Hands({ now: () => t }); g.set({ on: true }); t = 4000; assert.equal(g.busy, false);
});

test("no window is brought up over an app the person went to, unless it was asked for", async () => {
  const h = new Hands(), raised = [], s = new Stage({}, { on: true, hands: h, raise: async (a) => raised.push(a) });
  h.set({ on: true }); h.set({ on: false, app: "com.apple.Safari" });
  await s.enter("Notes"); assert.deepEqual(raised, []); assert.equal(await s.bring(false), false); assert.equal(await s.bring(true), true);
  h.fresh(); await s.enter("Mail"); assert.deepEqual(raised, ["Mail"]); assert.equal(await s.bring(false), true);
});

test("the executor presses nothing meanwhile, but reads", async () => {
  const calls = [], x = new NativeExecutor({}, () => {}, { client: { call: async (op) => { calls.push(op); return {}; } }, names: { resolve: async (n) => n }, quits: { has: () => false, clear() {}, check() {} }, cdp: null });
  x.notQuit = async () => {};
  hands.set({ on: true }); const p = x.op("click", { app: "Notes" }); await x.op("window", { app: "Notes" });
  assert.deepEqual(calls, ["window"]); hands.set({ on: false }); await p; assert.deepEqual(calls, ["window", "click"]);
});

test("a drawing is sent in pieces of about the same length, never none", () => {
  const l = (n) => [[0, 0], [n, 0]]; assert.equal(nextLines([l(9000), l(5)], 0, 1500).length, 1); assert.equal(nextLines([l(700), l(700), l(700), l(700)], 0, 1500).length, 3);
});

test("clicks in an app they were in all along keep Jarvis behind it; clicks in Jarvis's own app do not", () => {
  let t = 1e6; const h = new Hands({ now: () => t }); h.fresh(); h.work = "safari";
  h.set({ on: true, kind: "click", front: ["Mail", "com.apple.mail"] }); h.set({ on: false }); t += 5000;
  assert.equal(h.apart, true); t += 61000; assert.equal(h.apart, false);
  h.set({ on: true, kind: "click", front: ["Safari", "com.apple.Safari"] }); h.set({ on: false }); t += 1000; assert.equal(h.apart, false);
  h.set({ on: true, kind: "move", front: ["Mail", "com.apple.mail"] }); h.set({ on: false }); assert.equal(h.apart, false);
});
