// A page is seen being written (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { stepsOf } from "../src/agent/native-tools/write-live.js";

test("a page comes in a few steps, each longer, the last one whole, and a table never without its line of dashes", () => {
  const text = "# York\n| Place | Hours |\n|---|---|\n| A | 1 |\n| B | 2 |\n| C | 3 |\n| D | 4 |\n\nBook A first.", steps = stepsOf(text);
  assert.ok(steps.length >= 4 && steps.length <= 7); assert.equal(steps.at(-1), text);
  steps.forEach((s, i) => { if (i) assert.ok(s.startsWith(steps[i - 1]) && s.length > steps[i - 1].length); if (s.includes("Hours")) assert.ok(s.includes("|---|---|")); });
  assert.deepEqual(stepsOf("One line"), ["One line"]);
});
test("an Excel file never goes through Numbers", async () => {
  const { runNumbers } = await import("../src/agent/native-tools/iwork.js");
  assert.match((await runNumbers({ action: "create_table", rows: [["a"], ["b"]] }, { said: "Make an Excel file called Plants" })).text, /make_table/);
});
