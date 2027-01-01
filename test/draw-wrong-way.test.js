// 1 January 2027: after the third drawing the whiteboard zoomed in on it instead of showing all three, because a busy page looked like a wheel that counts the other way round.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wentBack } from "../src/drawing/sheet.js";

const from = { k: 0.82, sx: 100, sy: 50 }, plan = { k: 0.4, sx: 600, sy: 400 };
test("only a clear step the wrong way counts as the wheel counting the other way round", () => {
  assert.equal(wentBack(from, plan, { k: 1.32, sx: -200, sy: -150 }), true);
  for (const got of [from, { ...from, k: 0.8201 }, { k: 0.81, sx: 90, sy: 45 }, { k: 0.6, sx: 300, sy: 200 }, plan]) assert.equal(wentBack(from, plan, got), false);
  assert.equal(wentBack(from, from, plan), false);
});
