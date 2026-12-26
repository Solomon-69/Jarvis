// Steps are carried out while Claude is still writing them (src/fast/feed.js, plan.js, engine.js, channel/claude-hidden.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Feed, StepReader } from "../src/fast/feed.js";
import { fastAct } from "../src/fast/plan.js";
import { View } from "../src/fast/view.js";
import { Engine } from "../src/engine.js";

const tick = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));
const ok = (o) => ({ content: [{ type: "text", text: JSON.stringify(o) }], structuredContent: o });

/** A task whose act goes through the real engine loop, with an executor that only notes what it is told. */
function task({ fail = null, slow = 0 } = {}) {
  const did = [], calls = [], said = [];
  const x = { lastDumps: new Map(), frame: async () => null };
  const engine = Object.assign(Object.create(Engine.prototype), { x, lastDumps: new Map(), front: true,
    act: async (app, step) => { if (slow) await tick(slow); if (fail && JSON.stringify(step).includes(fail)) throw new Error("nothing called that"); did.push([app, step]); return "clicked"; }, until: async (app, w) => { did.push([app, { wait: w }]); return "there"; } });
  const run = { inbox: [], said: [], did: [], latest: new Map(), rules: {}, reply: (t) => { said.push(t); return { content: [{ type: "text", text: "Shown to the user." }] }; },
    execute: async (name, args, growing = {}) => {
      calls.push([name, args.app ?? args.url]);
      if (name === "open_app") { did.push(["open", args.url ?? args.app]); return { content: [{ type: "text", text: "ok: open" }] }; }
      if (name === "observe") return ok({ text: "0 window A" });
      const r = await engine.plan({ ...args, state: "none" }, growing);
      return ok({ ...r, state: "0 window A\n\t1 button B" });
    } };
  return { run, did, calls, said };
}
const write = async (reader, json, size, between = async () => {}) => { for (let i = 0; i < json.length; i += size) { reader.push(json.slice(i, i + size)); await between(); } };

test("steps are read out of a half-written call, whatever the size of the pieces", async () => {
  const args = { app: "Notes \"x\" {y}", steps: [{ press: "A } ] \" \\" }, { type: "line\n{[", into: "Body" }, { drag: { from: [1, 2], to: [3, 4] } }, { keys: ["up", "left"], repeat: 2 }], say: "Done, {all}", done: true };
  for (const size of [1, 3, 7, 1000]) {
    const steps = [], apps = []; let end = null;
    const r = new StepReader({ onApp: (a) => apps.push(a), onStep: (s) => steps.push(s), onEnd: (a) => (end = a) });
    await write(r, JSON.stringify(args), size); r.end();
    assert.deepEqual([apps, steps, end], [[args.app], args.steps, args]);
  }
});

test("a step is carried out before the call is written to its end", async () => {
  const t = task(), feed = new Feed(), over = fastAct(t.run, {}, new View(), feed);
  feed.app("Notes"); feed.add({ press: "One" }); await tick(5);
  assert.deepEqual(t.did, [["Notes", { click: "One" }]]);
  feed.add({ press: "Two" }); await tick(5);
  assert.equal(t.did.length, 2);
  assert.ok(feed.matches({ app: "Notes", steps: [{ press: "One" }, { press: "Two" }, { type: "x" }], say: "Written." }));
  const r = await over;
  assert.equal(t.did.length, 3); assert.equal(t.calls.filter(([n]) => n === "act").length, 1);
  assert.match(r.content[0].text, /^all 3 steps done/); assert.deepEqual(t.said, ["Written."]);
});

test("without an app nothing begins until it is known; a first step that opens one says it", async () => {
  const a = task(), f = new Feed(); const over = fastAct(a.run, {}, new View(), f);
  f.add({ press: "One" }); await tick(5); assert.equal(a.did.length, 0);
  f.app("Mail"); await tick(5); assert.equal(a.did.length, 1); f.close({ app: "Mail", steps: f.steps }); await over;
  const b = task(), g = new Feed(), o = fastAct(b.run, {}, new View(), g);
  g.add({ open: "https://example.com", app: "Safari" }); await tick(5); assert.deepEqual(b.did, [["open", "https://example.com"]]);
  g.add({ press: "More" }); await tick(5); assert.deepEqual(b.did[1], ["Safari", { click: "More" }]); g.close({ steps: g.steps }); await o;
});

test("the first step that fails ends the row, also what is still being written", async () => {
  const t = task({ fail: "Two" }), f = new Feed(), over = fastAct(t.run, {}, new View(), f);
  f.app("Notes"); f.add({ press: "One" }); f.add({ press: "Two" }); await tick(5); f.add({ press: "Three" }); f.close({ app: "Notes", steps: f.steps, say: "All done." });
  const r = await over;
  assert.equal(r.isError, true); assert.match(r.content[0].text, /step 2 .* failed/); assert.deepEqual(t.did.map(([, s]) => s.click), ["One"]); assert.deepEqual(t.said, []); assert.equal(f.ran, 1);
});

test("an answer that was cut off and comes again does nothing twice", async () => {
  const t = task(), f = new Feed(), over = fastAct(t.run, {}, new View(), f);
  f.app("Notes"); f.add({ press: "One" }); f.add({ press: "Two" }); await tick(5); f.lost(); await over;
  assert.equal(f.ran, 2);
  const g = new Feed({ done: f.steps.slice(0, f.ran) }), o = fastAct(t.run, {}, new View(), g);
  g.app("Notes"); g.add({ press: "One" }); g.add({ press: "Two" }); g.add({ press: "Three" }); await tick(5); g.close({ app: "Notes", steps: g.steps });
  assert.match((await o).content[0].text, /first 2 step\(s\) had been carried out already/);
  assert.deepEqual(t.did.map(([, s]) => s.click), ["One", "Two", "Three"]);
});

test("the same send button is not pressed twice in one row, and one delete by place is all", async () => {
  const t = task(), f = new Feed(), over = fastAct(t.run, {}, new View(), f);
  f.app("Mail"); f.add({ press: 4 }); f.add({ key: "delete" }); f.add({ press: 5 }); f.add({ key: "delete" }); f.close({ app: "Mail", steps: f.steps });
  const r = await over;
  assert.match(r.content[0].text, /rows move/); assert.equal(t.did.length, 3);
});

test("words of the user stop the row at once", async () => {
  const t = task({ slow: 5 }), f = new Feed(), over = fastAct(t.run, {}, new View(), f);
  f.app("Notes"); f.add({ press: "One" }); t.run.stopped = true; await tick(12); f.add({ press: "Two" }); f.lost(); await over;
  assert.ok(t.did.length <= 1);
});

test("what failed twice the same way is not to be tried like that again", async () => {
  const t = task({ fail: "Two" }), once = () => fastAct(t.run, { app: "Notes", steps: [{ press: "Two" }] }, new View()).then((r) => r.content[0].text);
  assert.doesNotMatch(await once(), /another way/); assert.match(await once(), /has failed 2 times this way.*another way/);
});
