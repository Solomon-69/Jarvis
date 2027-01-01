import { test } from "node:test";
import assert from "node:assert/strict";
import { instantPlan } from "../src/agent/instant.js";

const looksUp = (t) => /"lookup"/.test(JSON.stringify(instantPlan(t) ?? null));

test("the start of a question about the screen is not a word to look up", () => {
  for (const t of ["What does that", "what does this", "What does the", "what does that mean", "define that", "what does Anna"]) assert.equal(looksUp(t), false, t);
  for (const t of ["what does serendipity mean", "define serendipity", "look up the word serendipity"]) assert.equal(looksUp(t), true, t);
});
