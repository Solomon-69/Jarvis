// What is on record when a row of steps is broken off, and what begins no more (src/fast/plan.js, feed.js, agent/delegate.js, resume.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Feed } from "../src/fast/feed.js";
import { fastAct } from "../src/fast/plan.js";
import { View } from "../src/fast/view.js";
import { Engine } from "../src/engine.js";
import { DelegateRun } from "../src/agent/delegate.js";
import { resume } from "../src/agent/resume.js";

const tick = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));
const ok = (o) => ({ content: [{ type: "text", text: JSON.stringify(o) }], structuredContent: o });

/** A real task (delegate.js) over the real step loop; `slow` is the name of a step that takes until it is broken off. */
function task({ slow = "Slow" } = {}) {
  const did = [];
  const engine = Object.assign(Object.create(Engine.prototype), { x: { lastDumps: new Map(), frame: async () => null }, lastDumps: new Map(), front: true,
    act: async (app, step, _p, { signal } = {}) => { if (JSON.stringify(step).includes(slow)) await new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason), { once: true })); did.push([app, step]); return "clicked"; } });
  const sent = [], hub = { send: (m) => sent.push(m), label: () => "claude", attached: () => null, runs: null };
  const run = new DelegateRun({ id: "r1", instruction: "do it", context: {}, hub, rt: { log() {} }, emit() {} });
  run.execute = async (name, args, growing = {}) => {
    const ctl = new AbortController(); run.ctls.add(ctl);
    try {
      if (name === "open_app") { did.push(["open", args.url ?? args.app]); return { content: [{ type: "text", text: "ok: open" }] }; }
      if (name === "observe") return ok({ text: "0 window A" });
      const r = await engine.plan({ ...args, state: "none" }, { ...growing, signal: ctl.signal });
      return ctl.signal.aborted ? { content: [{ type: "text", text: "interrupted: steered by the user before the step finished." }], isError: true } : ok({ ...r, state: "0 window A\n\t1 button B" });
    } finally { run.ctls.delete(ctl); }
  };
  return { run, did, sent, view: new View() };
}
const names = (did) => did.map(([, s]) => s.click ?? s);

test("a row broken off in the middle says what was done, and the same send is not pressed again", async () => {
  const t = task(), steps = [{ press: "Write" }, { press: "Send" }, { press: "Slow" }];
  const over = t.run.act({ app: "Mail", steps }, t.view); await tick(10);
  t.run.steer("no, wait"); const r = await over;
  assert.deepEqual(names(t.did), ["Write", "Send"]);
  assert.match(r.content[0].text, /were carried out, do not do them again: .*"Send"/);
  assert.deepEqual(t.run.did, [{ app: "Mail", steps: [{ click: "Write" }, { click: "Send" }] }]);
  t.run.inbox = [];
  assert.match((await t.run.act({ app: "Mail", steps: [{ press: "Send" }] }, t.view)).content[0].text, /already pressed in this task/);
});

test("steps that are skipped because they were done still say in which app the next ones are", async () => {
  const t = task(), done = [{ open: "Mail" }];
  await fastAct(t.run, { app: "Notes", steps: [{ open: "Mail" }, { type: "hello" }] }, t.view, null, done);
  assert.equal(t.did.length, 1); assert.equal(t.did[0][0], "Mail");
  const all = await fastAct(t.run, { app: "Notes", steps: [{ open: "Mail" }], say: "Done." }, t.view, null, done);
  assert.match(all.content[0].text, /^all of these steps had been carried out already/);
});

test("stop, and words that change the task, end a row that is still being written: nothing after them begins", async () => {
  for (const say of [(r) => r.stop(), (r) => r.steer("no, not that one")]) {
    const t = task(), f = new Feed(); t.run.begin(f, t.view);
    f.app("Mail"); f.add({ press: "One" }); await tick(10);
    say(t.run); f.add({ open: "Notes" }); f.add({ press: "Send" }); await tick(5);
    const r = await t.run.act({ app: "Mail", steps: [{ press: "One" }, { open: "Notes" }, { press: "Send" }] }, t.view);
    assert.deepEqual(names(t.did), ["One"]); assert.equal(r.isError, true); assert.deepEqual(t.sent, []);
  }
});

test("the sentence going on stops nothing", async () => {
  const t = task(), f = new Feed(); t.run.begin(f, t.view);
  f.app("Mail"); f.add({ press: "One" }); await tick(5); t.run.steer("The user goes on: and the other", undefined, { soft: true });
  f.add({ press: "Two" }); await tick(5); f.close({ app: "Mail", steps: f.steps }); await f.over;
  assert.deepEqual(names(t.did), ["One", "Two"]);
});

test("a task that ends lets go of the row that was being written", async () => {
  const t = task(), f = new Feed(); t.run.begin(f, t.view); f.app("Mail"); f.add({ press: "One" }); await tick(5);
  t.run.finish(false, "The plan is used up.", "error"); f.add({ press: "Two" });
  await Promise.race([f.over, tick(200).then(() => assert.fail("still waiting"))]);
  assert.deepEqual(names(t.did), ["One"]);
});

test("one delete by place, also when a click between two of them begins a plan of its own", async () => {
  const t = task(), f = new Feed(), over = fastAct(t.run, {}, t.view, f);
  for (const s of [{ app: "Finder", key: "cmd+delete" }, { press: 5 }, { key: "cmd+delete" }]) { f.add(s); await tick(3); }
  f.close({ steps: f.steps }); await over;
  assert.ok(t.did.filter(([, s]) => s.key === "cmd+delete").length <= 1, JSON.stringify(t.did));
});

test("a new session waits until what the lost one had begun is over, and is told of it", async () => {
  const t = task({ slow: "never" }), sent = [];
  let let_go; const gate = new Promise((k) => (let_go = k)), ctl = {};
  t.run.ctls.add(ctl); t.run.atWork = gate.then(() => { t.run.ctls.delete(ctl); t.run.did.push({ app: "Mail", steps: [{ key: "cmd+Return" }] }); });
  const going = resume({ cutOff: async () => "", sendTask: async (r) => { sent.push(r.again); return true; }, rt: { log() {} } }, t.run, "a new session");
  await tick(10); assert.equal(sent.length, 0);
  let_go(); assert.equal(await going, true); assert.match(sent[0], /cmd\+Return/); t.run.finish(false, "x", "stopped");
});
