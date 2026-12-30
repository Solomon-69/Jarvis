// The second judgement of the usual way (30 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { forgetSecond, insteadOfDriving, lookAgain, secondFor } from "../src/agent/geoguessr/second.js";

const SIBAY = [52.3, 58.2], OSKEMEN = [50.33, 82.59], six = async () => ({ at: OSKEMEN, says: "Kazakh steppe" });

test("the AI follows the first judgement, so the better second one is pinned; once only", async () => {
  const x = {}; lookAgain(x, { at: SIBAY, named: false }, six);
  assert.deepEqual((await secondFor(x, [52.4, 58.1], 40)).at, OSKEMEN);
  assert.equal(await secondFor(x, SIBAY, 40), null);
});
test("a place the AI found itself stands, and so does a name that was read", async () => {
  const x = {}; lookAgain(x, { at: SIBAY, named: false }, six); assert.equal(await secondFor(x, [55.7, 37.6], 40), null);
  lookAgain(x, { at: SIBAY, named: true }, six); assert.equal(await secondFor(x, SIBAY, 40), null);
});
test("without a first judgement it counts unless the AI is sure within a few km; none, or a fault, leaves the AI's own", async () => {
  const x = {}; lookAgain(x, null, six); assert.deepEqual((await secondFor(x, SIBAY, 500)).at, OSKEMEN);
  lookAgain(x, null, six); assert.equal(await secondFor(x, SIBAY, 5), null);
  lookAgain(x, null, async () => { throw new Error("gone"); }); assert.equal(await secondFor(x, SIBAY, 500), null);
  lookAgain(x, null, six); forgetSecond(x); assert.equal(await secondFor(x, SIBAY, 500), null);
});
test("instead of driving on: the second judgement, once; without one it drives", async () => {
  const x = {}; assert.equal(await insteadOfDriving(x), null);
  lookAgain(x, { at: SIBAY, named: false }, six); assert.deepEqual((await insteadOfDriving(x)).at, OSKEMEN); assert.equal(await insteadOfDriving(x), null);
  lookAgain(x, null, async () => null); assert.equal(await insteadOfDriving(x), null);
});
