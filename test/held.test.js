import test from "node:test";
import assert from "node:assert/strict";
import { checkInput } from "../src/rules/index.js";
import { chords, heldStep, presses } from "../src/fast/held.js";
import { isFastStep } from "../src/fast/steps.js";
import { NativeInput } from "../src/executor/native/input.js";
import { DelegateRun } from "../src/agent/delegate.js";

test("one hold may take several keys together, or a whole run with its own times", () => {
  assert.deepEqual(presses({ hold: "w+a", ms: 1500 }), [{ key: "w", at: 0, ms: 1500 }, { key: "a", at: 0, ms: 1500 }]);
  assert.deepEqual(presses({ hold: ["Up", "Left"], ms: 200 }).map((p) => p.key), ["Up", "Left"]);
  assert.deepEqual(presses({ hold: [{ key: "Up", at: 0, ms: 4000 }, { key: "Left", at: 900, ms: 350 }] }), [{ key: "Up", at: 0, ms: 4000 }, { key: "Left", at: 900, ms: 350 }]);
  assert.deepEqual(presses({ hold: "+", ms: 10 }).map((p) => p.key), ["+"]);
  assert.throws(() => presses({ hold: "w" }), /ms/);
  assert.throws(() => presses({ hold: "w", ms: 700_000 }), /ten minutes/);
  for (const k of ["hold", "keydown", "keyup"]) assert.ok(isFastStep({ [k]: "w" }));
});

test("in a 3D view one hold runs, turns and shoots at the same time", async () => {
  const hold = [{ key: "w", at: 0, ms: 2000 }, { look: [300.4, -40], at: 200 }, { button: "left", at: 500, ms: 400 }];
  assert.deepEqual(presses({ hold }), [{ key: "w", at: 0, ms: 2000 }, { look: [300, -40], at: 200, ms: 250 }, { button: "left", at: 500, ms: 400 }]);
  assert.throws(() => presses({ hold: [{ look: "left" }] }), /two numbers/);
  assert.match(await heldStep({ holdKeys: async () => 2000 }, "Safari", { hold }, { on: async () => {} }), /held w, look, mouse for 2\.0 s/);
  assert.equal(await checkInput({}, "Safari", "holdKeys", [presses({ hold })]), undefined); // a turn has no key for the rules to judge
});

test("keys held together are judged as the shortcut they make", () => {
  assert.deepEqual(chords(["cmd", "q"]), ["cmd+q"]);
  assert.deepEqual(chords(["w", "a"]), ["w", "a"]);
});

test("the steps reach the helper, and nothing begins after Stop", async () => {
  const calls = [], x = { holdKeys: async (a, l) => { calls.push(["hold", l.length]); return 1500; }, keysDown: async (a, k) => { calls.push(["down", k]); }, keysUp: async (a, k) => { calls.push(["up", k]); return 0; } };
  const on = async () => {};
  assert.match(await heldStep(x, "Safari", { hold: "w+a", ms: 1500 }, { on }), /1\.5 s/);
  await heldStep(x, "Safari", { keydown: "w" }, { on }); await heldStep(x, "Safari", { keyup: true }, { on });
  assert.deepEqual(calls, [["hold", 2], ["down", ["w"]], ["up", null]]);
  const ctl = new AbortController(); ctl.abort(new Error("stopped by the user"));
  await assert.rejects(heldStep(x, "Safari", { hold: "w", ms: 5 }, { on, signal: ctl.signal }), /stopped/);
  assert.equal(calls.length, 3);
});

test("halt goes straight to the helper, past every queue, and never fails a stop", async () => {
  const ops = [], x = Object.assign(new NativeInput(), { client: { call: async (op) => { ops.push(op); throw new Error("gone"); } } });
  assert.equal(await x.halt(), null);
  assert.deepEqual(ops, ["halt"]);
});

test("Stop reaches the helper before anything else, once for a task", () => {
  const said = [], run = Object.assign(Object.create(DelegateRun.prototype), { rt: { executor: { halt: () => said.push("helper") } }, halt: () => said.push("steps"), finish: () => { said.push("end"); run.result = {}; } });
  run.stop(); run.stop();
  assert.deepEqual(said, ["helper", "steps", "end"]);
});
