// A wait for a counter goes on while the counter does (src/counting.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { countingTowards } from "../src/counting.js";

test("a number on its way is waited for, a still or missing one is not", () => {
  const c = countingTowards("# 25");
  assert.equal(c("heading # 3"), false, "one look says nothing yet");
  assert.equal(c("heading # 4"), true);
  assert.equal(c("a page without it"), false);
  const still = countingTowards("100 %");
  still("Exported 40 %"); assert.equal(still("Exported 40 %"), false);
  const clock = countingTowards("00:30");
  clock("left 01:12"); assert.equal(clock("left 01:11"), true);
  const words = countingTowards("Done");
  words("a"); assert.equal(words("b"), false);
  assert.equal(countingTowards(undefined)("x"), false);
});
