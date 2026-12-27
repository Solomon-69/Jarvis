// A small correction of a file that is there already (src/rules/small-change.js) is not writing over it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { asksForChange, smallChange } from "../src/rules/small-change.js";
import { checkReplace, withRules } from "../src/rules/index.js";

const OLD = "Birthday of Theo\n\nAmara: wooden train\nFelix: book about whales\nInes: red scarf\nGrandpa: 20 euros\n", NEW = OLD.replace("red", "blue");
test("a word put right, or a line added, is small; anything lost or written anew is not", () => {
  assert.ok(smallChange(OLD, NEW)); assert.ok(smallChange(OLD, `${OLD}Mina: a kite\n`));
  for (const next of ["", "Ines: blue scarf", OLD.replace("Felix: book about whales\n", ""), "A letter\n\nto\nsomebody\nelse\naltogether", OLD.replace(/: .*/g, ": nothing")]) assert.ok(!smallChange(OLD, next), next);
});
test("only when a change was asked for", () => {
  for (const s of ["The scarf was blue, not red, put that right in the letter and in the list.", "Change the date to Friday", "Can you correct that?"]) assert.ok(asksForChange([s]), s);
  for (const s of ["Write a letter to Ines", "What does the list say?", "Save it as presents"]) assert.ok(!asksForChange([s]), s);
});
test("the rule lets the correction through and still guards the file from everything else", async () => {
  const as = (said, old, next) => withRules({ said: [said], skipped: [] }, async () => checkReplace("/tmp/x.txt", old, next));
  await as("The scarf was blue, not red, put that right", OLD, NEW);
  await assert.rejects(as("The scarf was blue, not red, put that right", OLD, "Something else"), /writing over/);
  await assert.rejects(as("Save my letter as x", OLD, NEW), /writing over/);
  await assert.rejects(as("Change it", undefined, NEW), /writing over/);
});
