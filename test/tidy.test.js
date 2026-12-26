// The windows of a task: one large, or two that work together (src/agent/tidy.js).
import test from "node:test";
import assert from "node:assert/strict";
import { Tidy, chosen, tidyOf } from "../src/agent/tidy.js";

function desk(state, { front = null, narrow = false } = {}) {
  let t = 1_000_000; const calls = [], hits = { kept: [], ours: [] };
  const op = async (_name, { apps, newest }) => { calls.push([...apps]); const out = { placed: {}, left: {}, young: [] }; if (narrow && apps.length > 1) { out.alone = true; apps = [newest]; }
    for (const a of apps) { const s = typeof state[a] === "function" ? state[a](calls.length) : state[a]; if (s) out.left[a] = s; else out.placed[a] = [0, 0, 1, 1]; } return out; };
  const limit = { used: () => {}, ours: (a) => hits.ours.push(a), keep: async (a) => { hits.kept.push(a); } };
  return { calls, hits, tidy: new Tidy({ op, limit, front: () => front, now: () => t, wait: async (ms) => { t += ms; } }), pass: (ms) => { t += ms; } };
}

test("one app is large, and the next one is large as well", async () => {
  const d = desk({}); await d.tidy.opened("Notes", "open Notes"); await d.tidy.opened("Safari", "open Safari"); await d.tidy.opened("Safari", ""); await d.tidy.opened("TextEdit", "open TextEdit");
  assert.deepEqual(d.calls, [["Notes"], ["Safari"], ["TextEdit"]]); assert.deepEqual(d.hits.kept.at(-1), ["TextEdit"]);
});

test("two only when they ask for it, or something goes from one to the other", () => {
  const c = (o) => chosen({ seen: [], trail: ["Notes", "Safari"], app: "Safari", ...o });
  assert.deepEqual(c({ words: "put Notes and Safari side by side" }), ["Notes", "Safari"]);
  assert.deepEqual(c({ words: "open Notes, then compare it with the page in Safari" }), ["Notes", "Safari"]);
  assert.deepEqual(c({ words: "copy the first paragraph from Safari into Notes", app: "Notes", trail: ["Safari", "Notes"] }), ["Safari", "Notes"]);
  assert.deepEqual(c({ words: "open Notes and open Safari" }), ["Safari"]);
  assert.deepEqual(c({ words: "", app: "Notes", trail: ["Notes", "Safari", "Notes"], seen: ["Safari"] }), ["Notes"]); // gone back to: no reason to move anything
  assert.deepEqual(c({ words: "open Notes, type a list of ten fruits, then open Safari and search for apples" }), ["Safari"]);
  assert.deepEqual(c({ words: "Look the heights up in Safari and put them into a new table in Numbers. Then write a letter in TextEdit.", app: "Numbers", trail: ["Safari", "Numbers"] }), ["Safari", "Numbers"]);
  assert.deepEqual(c({ words: "Look the heights up in Safari and put them into a new table in Numbers. Then write a letter in TextEdit.", app: "TextEdit", trail: ["Safari", "Numbers", "TextEdit"], seen: ["Safari", "Numbers"] }), ["TextEdit"]);
  assert.deepEqual(c({ words: "write what is on the screen here into a note", app: "Notes", trail: ["Notes"], front: "Pages" }), ["Pages", "Notes"]);
  assert.deepEqual(c({ words: "", app: "Notes", trail: ["Notes", "Safari", "Notes"], seen: ["Notes", "Safari"] }), ["Notes", "Safari"]);
  assert.deepEqual(c({ words: "", app: "Mail", trail: ["Notes", "Safari", "Mail"], seen: ["Notes", "Safari"] }), ["Mail"]);
});

test("the first of two that belong together waits for the other", async () => {
  const d = desk({}); await d.tidy.opened("Notes", "open Notes next to TextEdit"); assert.deepEqual(d.calls, []);
  await d.tidy.opened("TextEdit", "open Notes next to TextEdit"); assert.deepEqual(d.calls, [["Notes", "TextEdit"]]);
});

test("no room for two: the one in use is large", async () => {
  const d = desk({}, { narrow: true }); await d.tidy.opened("Claude", ""); await d.tidy.opened("Notes", "Notes next to Claude");
  assert.deepEqual(d.calls.at(-1), ["Notes", "Claude"]); assert.deepEqual(d.tidy.apps, ["Notes"]);
});

test("a window that is not there yet is looked for again, for a while only", async () => {
  const d = desk({ Chess: (n) => (n < 4 ? "none" : null) }); await d.tidy.opened("Chess", ""); assert.equal(d.calls.length, 4); assert.ok(d.tidy.placed.Chess);
  const never = desk({ Chess: "closed" }); await never.tidy.opened("Chess", ""); assert.ok(never.calls.length < 70); assert.deepEqual(never.tidy.apps, []);
});

test("what the person moved, a full screen and a fixed window are left alone from then on", async () => {
  const d = desk({ Notes: (n) => (n > 2 ? "moved" : null), Calculator: "fixed" });
  await d.tidy.opened("Notes", ""); await d.tidy.opened("Calculator", ""); await d.tidy.opened("Safari", ""); await d.tidy.opened("Notes", "copy it from Safari into Notes"); const n = d.calls.length; await d.tidy.opened("Notes", ""); await d.tidy.opened("Calculator", "");
  assert.equal(d.calls.length, n); assert.ok(d.tidy.alone.has("notes") && d.tidy.alone.has("calculator"));
});

test("a window is placed once and then stays for the whole task, however often the task comes back to it", async () => {
  const d = desk({}); for (let i = 0; i < 20; i++) { await d.tidy.opened("Safari", "look it up in Safari and write it into Numbers"); await d.tidy.opened("Numbers", "look it up in Safari and write it into Numbers"); await d.tidy.opened("Mail", ""); }
  assert.deepEqual(d.calls, [["Safari"], ["Safari", "Numbers"], ["Mail"]]);
});

test("three side by side, when all three are asked for", async () => {
  const d = desk({}), r = await d.tidy.pair("Notes", "Safari", "TextEdit"); assert.deepEqual(d.calls.at(-1), ["Notes", "Safari", "TextEdit"]); assert.equal(r.overlap, false);
});

test("Jarvis itself is never placed, and without a helper nothing happens", async () => {
  const d = desk({}); await d.tidy.opened("Jarvis"); assert.equal(d.calls.length, 0); assert.equal(tidyOf({}).opened("Notes"), undefined);
});
