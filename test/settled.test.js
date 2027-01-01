import { parts } from "../src/agent/live/split.js";
import test from "node:test";
import assert from "node:assert/strict";
import { settled } from "../src/agent/settled.js";
import { nowLine } from "../src/agent/thread.js";

test("a value corrected on the spot is settled", () => {
  assert.equal(settled("set the volume to eighty, no, seventy"), "set the volume to seventy");
  assert.equal(settled("volume at like 80 uh no actually make it 65 percent please"), "volume at like 65 percent please");
  assert.equal(settled("add up what I spent on food, no wait, on travel, and stick the total in"), "add up what I spent on travel, and stick the total in");
  assert.equal(settled("put them in a folder called uh Screens, no wait call it Old Screens"), "put them in a folder called Old Screens");
  assert.equal(settled("a folder called Seaside, uh, no call it Coast, and tell me"), "a folder called Coast, and tell me");
  assert.equal(settled("book it for tuesday, sorry, wednesday at 3 pm no wait 4 pm"), "book it for wednesday at 4 pm");
});

test("words that take nothing back stay as spoken", () => {
  for (const s of ["one, two, three", "no more than 5 files", "there is no food on the table, no bread on the shelf", "send it to Ana, no reply needed"]) {
    assert.equal(settled(s), s);
  }
});

test("the coming week is written out", () => {
  assert.equal(nowLine("book it on Wednesday", new Date(2026, 11, 25, 9, 5)).includes("Wed 12-30"), true);
});

test("one name of a list is taken back, the others stay", () => {
  const baths = "Find out when the Roman Baths, the Fashion Museum, no, sorry, the Jane Austen Centre, Number One Royal Crescent and the American Museum are open.";
  const right = "Find out when the Roman Baths, the Jane Austen Centre, Number One Royal Crescent and the American Museum are open.";
  assert.equal(settled(baths), right);
  assert.match(parts(baths).parts.at(-1).text, /Roman Baths, the Jane Austen Centre/);
  assert.equal(settled("Find the inhabitants of Iceland, Sweden, no wait, Norway and Finland."), "Find the inhabitants of Iceland, Norway and Finland.");
  for (const same of ["Open Notes, no, sorry, Mail.", "Close everything, the tabs, no the tabs stay open.", "I want the blue one, the red one and no sugar.", "Show me Paris, Rome, and no hotels."]) assert.equal(settled(same), same);
});

test("a house number is no correction", () => {
  const t = "Find out when the Roman Baths, the Fashion Museum, no, sorry, the Jane Austen Centre, No. 1 Royal Crescent, and the American Museum are open";
  const right = "Find out when the Roman Baths, the Jane Austen Centre, Number 1 Royal Crescent, and the American Museum are open";
  assert.equal(settled(t), right);
  assert.deepEqual(parts(t).parts.map((p) => p.text), [right]);
  assert.equal(settled("Set it to 5. No. 6"), "Set it to 5. No. 6");
});
