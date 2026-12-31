// "The blue button", "the one on the left": what a thing looks like or where it is, not its name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pressHere, runPressHere } from "../src/agent/native-tools/press-here.js";

const bench = (app, ...names) => { const plans = [];
  return { plans, front: async () => ({ bundle: app }), rt: { engine: { x: { ax: async () => ["0 standard window Bench", ...names.map((n, i) => `\t${i + 1} button ${n}`)].join("\n") }, plan: async (p) => { plans.push(p); return { ok: true }; } } } }; };
const go = (said, b) => runPressHere(pressHere(said).args, { rt: b.rt, front: b.front });

test("a place, a colour or a size is known for what it is, a name stays a name", () => {
  for (const t of ["click the blue button", "press the button on the left", "click that one on the right", "press the top right button", "click the big green button", "click the sign on the left", "tap the icon in the top corner"]) assert.equal(pressHere(t)?.args.looks, true, t);
  for (const t of ["click Save", "press Align Left", "click Black Friday Deals", "click Top Stories", "press the Light Mode button", "click right", "click Red Sea", "press Not Now"]) assert.equal(pressHere(t)?.args.looks, undefined, t);
});

test("nothing of that name: the agent gets it at once, and nothing that only sounds alike is pressed", async () => {
  const b = bench("one", "Blur", "Save", "Lift"), from = Date.now();
  assert.match((await go("click the blue button", b)).text, /^error: .*looks like/);
  assert.match((await go("press the button on the left", b)).text, /^error: /);
  assert.ok(Date.now() - from < 500, `${Date.now() - from} ms`);
  assert.deepEqual(b.plans, []);
});

test("a button really called so is pressed", async () => {
  const b = bench("two", "Red", "Blue");
  assert.match((await go("click the blue button", b)).text, /^ok: Pressed “blue”/i);
  assert.deepEqual(b.plans, [{ app: "two", steps: [{ click: 2 }] }]);
});
