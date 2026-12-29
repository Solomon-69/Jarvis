import test from "node:test";
import assert from "node:assert/strict";
import { beside, roundOpened, roundScored, wouldBeRecord } from "../src/agent/geoguessr/records.js";

const game = (points, ms) => { const x = {}; roundOpened(x, true, 0); for (const p of points) { roundScored(x, p); roundOpened(x, false, 1); } return wouldBeRecord(x, ms); };
test("a game on the way to the list of the best is spoiled in its last round only", () => {
  assert.equal(game([5000, 5000, 5000, 5000], 120_000), true);
  assert.equal(game([4995, 4986, 4989, 4996], 100_000), true);
  assert.equal(game([5000, 5000, 5000, 4600], 120_000), false);
  assert.equal(game([5000, 5000, 5000], 60_000), false);
  assert.equal(game([5000, 5000, 5000, 5000], 400_000), false);
});
test("a new game begins with nothing", () => {
  const x = {}; roundOpened(x, true, 0); for (let i = 0; i < 4; i++) roundScored(x, 5000); roundScored(x, 5000, true);
  roundOpened(x, false, 0); assert.equal(wouldBeRecord(x, 1), false);
});
test("the pin beside lies about 180 km off, on land, and never beyond a pole", () => {
  assert.deepEqual(beside([50, 10]).map((v) => Math.round(v * 10) / 10), [48.4, 10]);
  assert.ok(beside([-80, 10])[0] > -80);
  assert.deepEqual(beside([50, 10], () => ({ sea: true })), [50, 10]);
});
