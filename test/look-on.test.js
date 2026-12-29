import test from "node:test";
import assert from "node:assert/strict";
import { haltLook, lookOn, signsIn } from "../src/agent/geoguessr/look-on.js";

const line = (text, x, y, width = 60, height = 14, confidence = 0.9) => ({ text, x, y, width, height, confidence });
const page = (lines) => ({ lines, width: 1000, height: 600 });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

test("signs are what stands in the street picture, not the page's own words", () => {
  const got = signsIn(page([line("A COMMUNITY WORLD", 100, 50), line("Google", 20, 580), line("© 2024 Google", 500, 300), line("Go0gle", 480, 330), line("SLOW", 500, 460), line("mumble", 450, 200, 60, 14, 0.3), line("GUESS", 850, 560), line("PORTNEUF", 500, 300), line("Bakery", 400, 320, 120, 30), line("x1", 300, 300)]));
  assert.deepEqual(got.map((s) => s.text), ["Bakery", "PORTNEUF"]);
});
test("it reads signs, turns and drives on while the AI thinks, and hands all of it over", async () => {
  const x = {}, did = [];
  const acts = { read: async () => page(did.includes("ahead") ? [] : [line("PORTNEUF", 500, 300)]), closer: async () => { did.push("closer"); return "sign"; }, turn: async () => { did.push("turn"); }, ahead: async () => { did.push("ahead"); return "road"; }, now: () => {} };
  lookOn(x, acts);
  await wait(2400);
  const r = await haltLook(x);
  assert.deepEqual(did.slice(0, 5), ["closer", "turn", "turn", "turn", "ahead"]);
  assert.equal(r.seen[0].what, "“PORTNEUF”, closer");
  assert.equal(r.seen[1].picture, "road");
  assert.ok(r.moved >= 8);
  assert.deepEqual(await haltLook(x), { seen: [], moved: 0 });
});
test("it ends at once when the AI is ready, and by itself when the task is over", async () => {
  const x = {}; let turns = 0, over = false;
  const acts = { read: async () => page([]), closer: async () => null, turn: async () => { turns++; }, ahead: async () => "road", now: () => {} };
  lookOn(x, acts);
  const from = Date.now();
  await haltLook(x);
  assert.ok(Date.now() - from < 60);
  assert.equal(turns, 0);
  lookOn(x, acts, { over: () => over });
  await wait(550); over = true; await wait(600);
  const at = turns; await wait(500);
  assert.equal(turns, at);
  await haltLook(x);
});
