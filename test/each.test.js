// One thing after another is read and sorted by a rule, with nothing asked in between (src/fast/each.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fastStep } from "../src/fast/steps.js";
import { ruleFor } from "../src/fast/each.js";

let apps = 0;
const run = async (texts, step, { gone = Infinity } = {}) => {
  const did = [], x = { watch: async () => ({ text: texts.shift() ?? "", changed: true }), click: async (_a, t) => { if (did.length >= gone) throw new Error("stale"); did.push(String(t)); } };
  let asked = 0; const said = await fastStep({ x }, `App ${++apps}`, { each: [100, 100, 400, 80], ...step }, { target: async (t) => { asked++; return t === "SEEN" ? 7 : 8; }, on: async () => {} });
  return { did, said, asked };
};

test("words seen before and new ones, in whatever writing; each button is looked up once", async () => {
  const r = await run(["Harbour", "candle", "HARBOUR", "Candle.", "lemon"], { press: { seen: "SEEN", new: "NEW" }, times: 5 });
  assert.deepEqual(r.did, ["8", "8", "7", "7", "8"]); assert.equal(r.asked, 2); assert.match(r.said, /^5 done \(new: 3, seen: 2\)/);
});

test("words of a rule go first, whole words only; without a rule it stops and says what was there", async () => {
  assert.equal(ruleFor("dark red", new Set(), { "red|pink": 1, else: 2 }), "red|pink"); assert.equal(ruleFor("reduce", new Set(), { red: 1, else: 2 }), "else");
  const r = await run(["red", "green"], { press: { red: [1, 2] } }); assert.deepEqual(r.did, ["1,2"]); assert.match(r.said, /no rule for "green"/);
});

test("it ends when nothing is there any more, or the button has gone", async () => {
  assert.match((await run(["a word"], { press: { else: "NEW" } })).said, /^1 done .*nothing to read/);
  assert.match((await run(["a word", "one more"], { press: { else: "NEW" } }, { gone: 1 })).said, /^1 done .*not there any more/);
});

test("what cannot be taken back is not pressed by a rule", async () => {
  for (const label of ["Delete", "Send", "Buy now"]) await assert.rejects(() => run(["x"], { press: { else: label } }), /decide it one by one/);
});

test("what is still there after the press is not answered twice, and a place that is such a button is found out", async () => {
  let n = 0; const did = [], opts = { target: async () => 1, on: async () => {} };
  const x = { watch: async () => ({ text: "moon", changed: n++ === 0 }), click: async () => did.push("press"), probe: async (_a, t) => ({ labels: t[0] === 9 ? ["Delete"] : ["Next"] }) };
  assert.match(await fastStep({ x }, "A page", { each: [0, 0, 99, 99], press: { else: [1, 1] } }, opts), /^1 done .*"moon" is still there/); assert.equal(did.length, 1);
  assert.match(await fastStep({ x }, "Another", { each: [0, 0, 99, 99], press: { else: [9, 9] } }, opts), /^0 done .*"Delete" is not pressed by a rule/); assert.equal(did.length, 1);
});

test("a second call shortly after goes on with what was seen", async () => {
  const x = { watch: async () => ({ text: "moon", changed: true }), click: async () => {} }, go = () => fastStep({ x }, "Notebook", { each: [0, 0, 99, 99], press: { seen: [1, 1], new: [2, 2] }, times: 1 }, { target: async () => 1, on: async () => {} });
  assert.match(await go(), /new: 1/); assert.match(await go(), /seen: 1/);
});
