// Sizing a window touches nothing in an app: allowed in the Claude app too (src/rules/index.js).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../src/rules/index.js", import.meta.url), "utf8");
const only = eval(/const WINDOW_ONLY = (\/.*\/i);/.exec(src)[1]);
test("only items that move or size a window", () => {
  for (const x of ["Fill", "Center", "Zoom", "Minimize", "Left & Right", "Move to MacBook Air"]) assert.ok(only.test(x), x);
  for (const x of ["Close", "Accept", "Allow once", "New Window", "Bypass permissions", "Delete"]) assert.ok(!only.test(x), x);
});
