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
