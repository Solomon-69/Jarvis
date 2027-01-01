import { test } from "node:test";
import assert from "node:assert/strict";
import { whichWords } from "../src/agent/which/words.js";
import { runInFront } from "../src/agent/native-tools/in-front.js";

test("a second job in the sentence is no name of a tab", () => {
  assert.equal(whichWords("Close the banana bread page in Safari and quit PowerPoint and Numbers. Don't save Monthly Costs."), null);
  assert.deepEqual(whichWords("close the banana bread page in Safari").steps[0].names, ["banana bread"]);
  assert.deepEqual(whichWords("close the weather tab and the music tab").steps[0].names, ["weather", "music"]);
});
test("a part of a page is found by the first of its words", async () => {
  const asked = [], x = { key() {}, pagePart: async (_, w) => { asked.push(w); return w === "Intelligence" ? { shown: true, heading: "Intelligence" } : { no: "words" }; } };
  const go = (text) => runInFront({ action: "scroll_to", app: "com.apple.Safari", text }, { os: "darwin", rt: { engine: { x } } });
  assert.match((await go("Intelligence maze and problem-solving experiments")).text, /^ok: The part “Intelligence”/);
  assert.deepEqual(asked, ["Intelligence maze and problem-solving experiments", "Intelligence maze", "Intelligence"]);
  assert.match((await go("the moon")).text, /never says "the moon"/);
});
