import { test } from "node:test";
import assert from "node:assert/strict";
import { fileShown, onlyTells, shownWords } from "../src/agent/file-shown.js";

const OLD = { text: "“Rivers Quiz” can’t be opened right now. Operation not permitted", buttons: ["OK"], kind: "app" };
const world = (boxes, title, after = 0) => { let t = 0; const pressed = []; return { pressed, at: { now: () => t, wait: async (ms) => { t += ms; } },
  x: { popups: async () => boxes.slice(0, 1), popupPress: async (_a, b) => { boxes.shift(); pressed.push(b.text); return { result: "closed" }; }, op: async () => ({ title: t >= after && !boxes.length ? title : "" }) } }; };

test("boxes about other files are pressed away, then the window of this one is waited for", async () => {
  const w = world([OLD, { ...OLD, text: "“Planets” can’t be opened right now." }], "Film votes", 300), r = await fileShown(w.x, "Numbers", "/tmp/a/Film votes.csv", w.at);
  assert.equal(r.shown, true);
  assert.equal(w.pressed.length, 2);
  assert.match(shownWords("Numbers", "/tmp/a/Film votes.csv", r), /^ok: Numbers opened Film votes\.csv \(closed first: “Rivers Quiz”/);
});

test("a box about this file, or one with a choice, is not pressed: the answer says that it is in the way", async () => {
  assert.equal(onlyTells({ text: "“Film votes” is damaged", buttons: ["OK"] }, "Film votes"), false);
  const w = world([{ text: "Do you want to keep the old version?", buttons: ["Keep", "Discard"] }], "Film votes"), r = await fileShown(w.x, "Numbers", "/tmp/Film votes.csv", w.at);
  assert.deepEqual(w.pressed, []);
  assert.match(shownWords("Numbers", "/tmp/Film votes.csv", r), /^error: Numbers was given Film votes\.csv, but a box stands in the way: Do you want.*\[Keep, Discard\]/);
});

test("an app that is slow is not called open", async () => {
  const w = world([], "", 0), r = await fileShown(w.x, "PowerPoint", "/tmp/Talk.pptx", w.at);
  assert.match(shownWords("PowerPoint", "/tmp/Talk.pptx", r), /is opening Talk\.pptx; its window was not up yet/);
});
