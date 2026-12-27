// A small correction of a file that is there already (src/rules/small-change.js) is not writing over it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { asksForChange, smallChange } from "../src/rules/small-change.js";
import { checkReplace, withRules } from "../src/rules/index.js";

const OLD = "Birthday of Theo\n\nAmara: wooden train\nFelix: book about whales\nInes: red scarf\nGrandpa: 20 euros\n", NEW = OLD.replace("red", "blue");
const SAID = "The scarf was blue, not red, put that right in the letter and in the list.", F = "/tmp/Presents.txt";
test("a word put right is small; anything lost, added in bulk or written anew is not", () => {
  assert.ok(smallChange(OLD, NEW, SAID));
  for (const next of ["", OLD, "Ines: blue scarf", OLD.replace("Felix: book about whales\n", ""), "A letter\n\nto\nsomebody\nelse\naltogether", OLD.replace(/: .*/g, ": nothing"), OLD.replace("20 euros", "2 euros"), OLD.replace("20 euros", "money")]) assert.ok(!smallChange(OLD, next, SAID), next);
  const long = "Dear Anna, thank you for the lovely evening and for the cake that you brought along for all of us last Sunday";
  assert.ok(!smallChange(long, long.split(" ").slice(0, 12).join(" "), "change the letter")); assert.ok(!smallChange("Anna owes me 500 euros", "Anna owes me", "change the list"));
  const prices = Array.from({ length: 100 }, (_, i) => `thing ${i} costs ${i}00`).join("\n"); assert.ok(!smallChange(prices, prices.replace(/ costs \d00$/gm, " costs"), "change the list"));
  assert.ok(smallChange("rent 1200", "rent 1250", "Change the rent in the list to 1250")); assert.ok(!smallChange("rent 1200", "rent 12", "Change the list"));
  assert.ok(!smallChange("Caf\uFFFD red", "Caf\uFFFD blue", SAID));
});
test("only when a change of this file was asked for", () => {
  for (const s of [SAID, "Change the date in the presents to Friday", "Can you correct that in the list?", "Please fix it in my letter", "No, change the date in the list"]) assert.ok(asksForChange([s], F), s);
  for (const s of ["Do not change anything in the list", "Don't fix it in the letter", "Add the numbers in the list up and tell me", "Open the edit menu", "No cambies la lista", "Is that list correct?", "Change the volume", "Write a letter to Ines", "What does the list say?"]) assert.ok(!asksForChange([s], F), s);
});
test("the rule lets the correction through and still guards the file from everything else", async () => {
  const as = (said, old, next) => withRules({ said: [said], skipped: [] }, async () => checkReplace("/tmp/x.txt", old, next));
  await as(SAID, OLD, NEW);
  await assert.rejects(as(SAID, OLD, "Something else"), /writing over/);
  await assert.rejects(as("Save my letter as x", OLD, NEW), /writing over/);
  await assert.rejects(as("Change it", undefined, NEW), /writing over/);
});
