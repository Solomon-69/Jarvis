// A pattern is pressed in its order and a signal answered at once, with nothing asked in between (src/fast/watch.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fastStep } from "../src/fast/steps.js";

const hands = (seen) => { const did = []; return { did, x: { watch: async (_a, o) => { did.push(o.area ? "look" : "wait"); return seen.shift(); }, click: async (_a, p) => did.push(p.join()) } }; };
const opts = { target: async (t) => t, on: async () => {} }, board = [100, 100, 400, 400];

test("watch presses what lit up, round after round, until nothing lights up", async () => {
  const h = hands([{ ms: 900, spots: [[150, 150, 0]] }, { ms: 1500, spots: [[150, 150, 0], [300, 300, 500]] }, { ms: 6000, spots: [] }]);
  const said = await fastStep(h, "Safari", { watch: board, press: true, times: 9 }, opts);
  assert.deepEqual(h.did, ["look", "150,150", "look", "150,150", "300,300", "look"]); assert.match(said, /^2 rounds answered, the last one 2 long; then nothing lit up within 6 s/);
});

test("without press it only tells the places; another picture ends it; an area is needed", async () => {
  assert.match(await fastStep(hands([{ ms: 1, spots: [[1, 2, 0], [3, 4, 9]] }]), "Safari", { watch: board }, opts), /in this order: \[1, 2\] \[3, 4\]/);
  assert.match(await fastStep(hands([{ ms: 1, other: true }]), "Safari", { watch: board, press: true }, opts), /became another one/);
  await assert.rejects(() => fastStep(hands([]), "Safari", { watch: [1, 2] }, opts), /needs an area/);
});

test("when presses at the moment of the change, and nothing when none comes", async () => {
  const h = hands([{ came: true, ms: 2300 }]); assert.match(await fastStep(h, "Safari", { when: [640, 400] }, opts), /changed after 2\.3 s/); assert.deepEqual(h.did, ["wait", "640,400"]);
  const no = hands([{ came: false, ms: 20000 }]); await assert.rejects(() => fastStep(no, "Safari", { when: [640, 400] }, opts), /nothing was pressed/); assert.deepEqual(no.did, ["wait"]);
});

test("between two presses of a pattern the glow of the first can end: a game that still glows takes no press", async () => {
  const at = [], x = { watch: async () => ({ ms: 1, spots: [[1, 1], [1, 1], [2, 2]] }), click: async () => at.push(Date.now()) };
  await fastStep({ x }, "Safari", { watch: [0, 0, 99, 99], press: true }, { target: async () => 1, on: async () => {} });
  assert.equal(at.length, 3);
  for (const k of [1, 2]) assert.ok(at[k] - at[k - 1] >= 280, `${at[k] - at[k - 1]} ms`);
});
