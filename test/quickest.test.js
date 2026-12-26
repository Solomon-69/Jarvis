// The order of the ways for a whole job (src/fast/quickest.js): script first where it is allowed, the hand otherwise, and the other at once on failure.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setScriptGate } from "../src/agent/native-tools/may-script.js";
import { quickest } from "../src/fast/quickest.js";

const mac = { skip: process.platform !== "darwin" };
const fake = () => { const calls = []; return { calls, rt: { log() {}, engine: { x: {} } }, execute: async (n) => { calls.push(n); return { content: [{ type: "text", text: n === "act" ? '{"state":"1 text area Value: Milk","events":[]}' : "ok" }] }; } }; };
afterEach(() => setScriptGate(null));

test("where the app may be scripted the script goes first and nothing is clicked", mac, async () => {
  setScriptGate(async () => "yes");
  const run = fake();
  assert.equal((await quickest(run, "new_note", { text: "Milk" }, async () => ({ text: "ok: made" }))).text, "ok: made");
  assert.deepEqual(run.calls, []);
});

test("without that permission nobody is asked and the hand does it", mac, async () => {
  for (const state of ["ask", "no", "off"]) {
    const asked = [];
    setScriptGate(async (app, o) => { asked.push(o.ask); return state; });
    const run = fake(); let scripts = 0;
    assert.match((await quickest(run, "new_note", { text: "Milk" }, async () => { scripts++; return { text: "ok" }; })).text, /a new note says “Milk/);
    assert.equal(scripts, 0);
    assert.deepEqual(asked, [false]);
  }
});

test("a script that fails is followed by the hand at once, but never when the note may already stand", mac, async () => {
  setScriptGate(async () => "yes");
  const run = fake();
  assert.match((await quickest(run, "new_note", { text: "Milk" }, async () => ({ text: "error: Notes got an error" }))).text, /a new note says/);
  const half = fake();
  assert.match((await quickest(half, "new_note", { text: "Milk" }, async () => ({ text: "error: the note was made but its text does not read back as asked" }))).text, /was made/);
  assert.deepEqual(half.calls, []);
});

test("a job no hand and no script order is known for goes to its tool once", mac, async () => {
  let n = 0;
  assert.equal((await quickest(fake(), "reminders", {}, async () => { n++; return { text: "ok" }; })).text, "ok");
  assert.equal(n, 1);
});
