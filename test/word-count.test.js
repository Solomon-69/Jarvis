import test from "node:test";
import assert from "node:assert/strict";
import { typedNote, wordsIn } from "../src/rules/word-count.js";

test("words are counted as a person counts them", () => {
  for (const [t, n] of [["", 0], ["one", 1], ["Dear Ines,\n\nit's nine o'clock – really!", 6], ["15:00 to 22:30 • food", 4], ["a  b\tc", 3]]) assert.equal(wordsIn(t), n, t);
});
test("a longer text says its number when it is typed, a short one does not", () => {
  assert.equal(typedNote("hello there"), "typed");
  assert.equal(typedNote("word ".repeat(83)), "typed, 83 words");
});
