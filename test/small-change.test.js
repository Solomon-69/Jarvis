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
test("a mistake that was to be found: one number of a line may become the right one, nothing else", () => {
  const bill = "Rolls, 80 at 0.35   28.00\nPlates, 5 at 2.40   14.00\nTotal   42.00", right = bill.replace("14.00", "12.00"), find = "Something is wrong in the bill. Please find the mistake and put it right in the file.";
  assert.ok(smallChange(bill, right, find)); assert.ok(smallChange(bill, right.replace("42.00", "40.00"), [find]));
  assert.ok(!smallChange(bill, right, "Change the bill")); assert.ok(!smallChange(bill, right, "Find the mistake, but do not correct it in the file"));
  assert.ok(!smallChange(bill, bill.replace("14.00", ""), find)); assert.ok(!smallChange(bill, bill.replace("5 at 2.40   14.00", "4 at 3.00   12.00"), find));
  assert.ok(!smallChange(bill, "Rolls, 80 at 0.35   27.00\nPlates, 5 at 2.40   12.00\nTotal   39.00", find));
});

test("capital letters and \"write … instead\" are corrections too; nothing larger gets through by them", () => {
  const old = "tomato\nsow: 7 April\nChecked: yes\n", file = "/x/01 Tomato.txt";
  const may = (w, next) => asksForChange([w], file) && smallChange(old, next, [w]);
  assert.equal(may("Change the file 01 Tomato.txt: the name with a capital letter.", old.replace("tomato", "Tomato")), true);
  assert.equal(may("On the ones with an even number write Checked: no instead.", old.replace("yes", "no")), true);
  assert.equal(may("On the ones with an even number write Checked: no instead.", "Checked: no\n"), false, "lines are lost");
  assert.equal(may("Write a new letter instead of calling.", old.replace("yes", "no")), false);
  assert.equal(may("Read 01 Tomato.txt to me.", old.replace("yes", "no")), false);
});
