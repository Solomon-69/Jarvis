// A row of steps named once and used with other values (src/fast/forms.js), also while the answer is still being written.
import test from "node:test";
import assert from "node:assert/strict";
import { unfold } from "../src/fast/forms.js";
import { Feed, StepReader } from "../src/fast/feed.js";
import { fastAct, segments } from "../src/fast/plan.js";
import { View } from "../src/fast/view.js";

const BOX = { as: "box", do: [{ key: "r" }, { drag: { from: "$1", to: "$2" } }, { type: "$3 in $4" }] };

test("a named row is filled in with the values given, whole or inside a text", () => {
  const forms = new Map(), { list } = segments("Safari", [BOX, { box: [[1, 2], [3, 4], "Fridge", "blue"] }, { key: "escape" }], forms);
  assert.deepEqual(list, [{ app: "Safari", steps: [{ key: "r" }, { drag: { from: [1, 2], to: [3, 4] } }, { type: "Fridge in blue" }, { key: "escape" }] }]);
  assert.deepEqual(unfold({ box: [[5, 6], [7, 8], "Sink", "red"] }, forms).steps.length, 3, "a later act knows it too");
  forms.set("tick", [{ press: "$1" }]);
  assert.deepEqual([unfold({ tick: [4, 5] }, forms).steps, unfold({ tick: "Milk" }, forms).steps, unfold({ tick: [[4, 5]] }, forms).steps], [[{ press: [4, 5] }], [{ press: "Milk" }], [{ press: [4, 5] }]]);
});

test("what cannot be a name, or lacks a value, is said and nothing is done", () => {
  assert.match(segments("Safari", [{ as: "type", do: [{ key: "a" }] }]).error, /another word/);
  assert.match(segments("Safari", [BOX, { box: [[1, 2]] }]).error, /needs 4 values/);
  assert.match(segments("Safari", [{ as: "x1", do: [] }]).error, /list of steps/);
  assert.deepEqual(unfold({ key: "a" }, new Map()).steps, [{ key: "a" }]);
});

test("each use runs as soon as it is written, and the rules see the steps in full", async () => {
  const ran = [], x = "0 standard window Drawing, ID: w";
  const run = { inbox: [], execute: async (name, args, hooks = {}) => { // like the engine: what is there, then what still comes
    if (name === "observe") return { content: [{ type: "text", text: x }] };
    const steps = [...args.steps]; for (let i = 0; i < steps.length; i++) { ran.push(steps[i]); hooks.onDone?.(i); if (hooks.feed && i === steps.length - 1) { const next = await hooks.feed.peek(); if (next) { hooks.feed.take(); steps.push(next); } } }
    return { content: [{ type: "text", text: JSON.stringify({ ok: true, effect: "confirmed", events: steps.map((_, i) => ({ i, effect: "confirmed", note: "pressed" })), state: x }) }] }; } };
  const feed = new Feed(), reader = new StepReader({ onApp: (n) => feed.app(n), onStep: (s) => feed.add(s), onEnd: (a) => feed.close(a) });
  const done = fastAct(run, {}, new View(), feed), tick = () => new Promise((r) => setTimeout(r, 5));
  reader.push(`{"app": "Safari", "steps": [${JSON.stringify({ as: "dot", do: [{ key: "o" }, { press: "$1" }] })}, {"dot": [1, 2]}, `); await tick();
  assert.deepEqual(ran, [{ key: "o" }, { click: [1, 2] }], "the first is done while the second is being written");
  reader.push('{"dot": [3, 4]}]}'); reader.end(); await done;
  assert.deepEqual(ran.slice(2), [{ key: "o" }, { click: [3, 4] }]);
});
