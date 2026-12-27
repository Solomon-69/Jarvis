// Its own answer heard as the same order once more (src/agent/own-sound.js).
import test from "node:test";
import assert from "node:assert/strict";
import { soundsLike } from "../src/agent/own-sound.js";
import { overItsVoice, preVerdict } from "../src/agent/voicecmd.js";

test("its own words, heard a little wrong", () => {
  for (const [heard, said] of [["Close bore tab.", "Closed 4 tabs. Recipes is still open."], ["close the tab", "Closed the tab."], ["Close the garden tab", "Closed the garden tab."], ["Open calculator", "Opened Calculator."],
    ["delete the last line", "Deleted the last line."], ["reload the page", "Reloaded the page."], ["close for tabs", "Closed 4 tabs. Recipes is still open."]]) {
    assert.ok(soundsLike(heard, said), heard);
    assert.equal(overItsVoice(heard, [said]), true, heard);
    assert.equal(preVerdict(heard, { spoken: [said], said: [], over: true })?.by, "echo", heard);
  }
});
test("an order of the person's own is kept, also while it speaks", () => {
  for (const [heard, said] of [["Close the music tab", "Closed the garden tab."], ["Open Safari", "Notes is open."], ["turn the volume down", "Closed 4 tabs. Recipes is still open."], ["open the garden page", "Closed the tab."],
    ["stop", "Stopped the music."], ["make a folder called Summer", "Closed the tab."], ["reopen it", "Closed the tab."], ["quit the calculator", "Calculator is open."]]) assert.equal(overItsVoice(heard, [said]), false, heard);
});
test("the same order again, after it has finished speaking, is an order", () => {
  assert.equal(preVerdict("Close the tab", { spoken: ["Closed the tab."], said: ["Close the tab"], over: false }), null);
});
test("one word is enough while the sentence is still coming", () => {
  assert.ok(soundsLike("close", "Closed 4 tabs.", { begun: true })); assert.ok(!soundsLike("close", "Closed 4 tabs.")); assert.ok(!soundsLike("open", "Closed 4 tabs.", { begun: true }));
});
