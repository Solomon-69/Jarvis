import { test } from "node:test";
import assert from "node:assert/strict";
import { withEnd } from "../src/voice/tail.js";

test("the last words of a long sentence are taken from its end, when only the end has them", () => {
  assert.equal(withEnd("Look it up, and put both in a note called Jarvis.", "both in a no-called Jarvis Test Museum."), "Look it up, and put both in a note called Jarvis Test Museum.");
  assert.equal(withEnd("He is eight, and his train gets in", "his train gets in at half past ten."), "He is eight, and his train gets in at half past ten.");
  assert.equal(withEnd("There is a lovely bakery two street.", "bakery two streets away, a few lines under each."), "There is a lovely bakery two streets away, a few lines under each.");
});

test("nothing is added when both end alike, share nothing, or the end goes on for too long", () => {
  const whole = "Put the lakes into a table, the deepest one first.";
  for (const end of ["a table, the deepest one first.", "table the deepest first", "", "thank you.", "the deepest one first. " + "word ".repeat(12)]) assert.equal(withEnd(whole, end), whole, end);
  assert.equal(withEnd("", "hello there"), "");
});
