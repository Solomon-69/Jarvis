// Requests said with the slips of everyday speech (round of 31 Dec 2026): the name half heard, "no" in the middle, "I meant" at the end.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isCalled, nameRight } from "../src/voice/called.js";
import { Live } from "../src/agent/live/live.js";
import { planPart } from "../src/agent/live/plan.js";
import { instantPlan } from "../src/agent/instant.js";
import { parts } from "../src/agent/live/split.js";
import { placesIn } from "../src/agent/live/places.js";

const texts = (t) => parts(t).parts.map((p) => p.text);
const tick = () => new Promise((r) => setTimeout(r, 5));
const APPS = ["Safari", "Notes", "Reminders", "Calculator"], find = (n) => APPS.find((a) => a.toLowerCase() === String(n).toLowerCase().trim()) ?? null;
const plan = (t, at) => planPart(t, at, { plan: (x) => instantPlan(x, { find, os: "darwin" }) });

test("a name that was nearly heard still calls, and is written right", () => {
  assert.equal(nameRight("Hey JavaScript, open Notes."), "Hey Jarvis, open Notes.");
  assert.equal(nameRight("Hey Jarvett. Write a note."), "Hey Jarvis. Write a note.");
  for (const t of ["Hey Jarvis, open Notes.", "Open the JavaScript file.", "Hey Javier, come here.", "Hey James, wait."]) assert.equal(nameRight(t), t);
  assert.ok(isCalled("Hey JavaScript, open Notes."));
  for (const t of ["Hey Javier, come here.", "JavaScript is hard.", "Hey Charlie."]) assert.ok(!isCalled(t), t);
});

test("a no after a pause turns the words round", () => {
  assert.deepEqual(texts("Open notes, no reminders."), ["Open reminders"]);
  assert.deepEqual(texts("Open Notes. No, Reminders."), ["Open Reminders"]);
  assert.deepEqual(texts("Set the volume to 30, no, 20"), ["Set the volume to 20"]);
  assert.deepEqual(texts("Make it quieter. No, darker I meant."), ["Make it darker"]);
  assert.deepEqual(texts("Open Safari, Notes I meant."), ["Open Notes"]);
});

test("a no that corrects nothing changes nothing", () => {
  for (const t of ["Write a note that says bread, no milk", "Play some music, no ads", "Tell me what I meant"]) assert.equal(parts(t).back, false, t);
});

test("a correction that comes as its own sentence puts right the last thing done", async () => {
  const log = [], live = new Live({ plan, log: () => {}, act: async (calls, words) => { log.push(words); return { ok: true, text: "ok", undo: async () => { log.push(`undo ${words}`); } }; } });
  live.heard("a", "Make it quieter.", { final: true }); await tick(); assert.ok(live.settle("Make it quieter.")); await tick();
  live.heard("b", "No, darker I meant.", { final: true }); await tick();
  const end = live.settle("No, darker I meant."); await tick();
  assert.ok(end);
  assert.deepEqual(log.map((x) => x.toLowerCase().replace(/\.$/, "")), ["make it quieter", "undo make it quieter", "make it darker"]);
});

test("a new request after a finished one leaves the finished one alone", async () => {
  const log = [], live = new Live({ plan, log: () => {}, act: async (c, words) => { log.push(words); return { ok: true, text: "ok", undo: async () => { log.push("undo"); } }; } });
  live.heard("a", "Open Notes.", { final: true }); await tick(); live.settle("Open Notes."); await tick();
  live.heard("b", "Open Safari.", { final: true }); await tick(); live.settle("Open Safari."); await tick();
  assert.ok(!log.includes("undo"));
});

test("back to how it was brings the last changed level back, and only that", async () => {
  const { levelChanged, levelPassed, backToLevel } = await import("../src/agent/levels.js");
  levelChanged("brightness", 45, 33);
  assert.deepEqual(backToLevel("And back to how it was."), { name: "mac", args: { do: "brightness", to: "45" } });
  assert.equal(backToLevel("Put the volume back to how it was"), null);
  assert.equal(backToLevel("Tell me how it was"), null);
  assert.deepEqual(instantPlan("And back to how it was.", { find, os: "darwin" }).rounds, [[{ name: "mac", args: { do: "brightness", to: "45" } }]]);
  levelPassed();
  assert.equal(backToLevel("back to how it was"), null);
});

test("an app counts as in front only when it is", async () => {
  const { surelyInFront } = await import("../src/agent/in-front.js");
  const run = async (fronts, openFixes) => { let opened = 0; const r = await surelyInFront("TextEdit", async () => { opened++; }, { resolve: async () => "com.apple.TextEdit", sleep: async () => {}, front: async () => (opened && openFixes ? { bundle: "com.apple.TextEdit" } : fronts) }); return { ...r, opened }; };
  assert.deepEqual(await run({ bundle: "com.apple.TextEdit", name: "Éditeur" }), { ok: true, front: "Éditeur", opened: 0 });
  assert.equal((await run({ bundle: "com.apple.finder", name: "Finder" }, true)).opened, 1);
  assert.deepEqual(await run({ bundle: "com.apple.finder", name: "Finder" }), { ok: false, front: "Finder", opened: 1 });
});

test("what opens early reads a correction as the parts do: nothing taken back is opened again", () => {
  const apps = { notes: "Notes", reminders: "Reminders", calendar: "Calendar" };
  const plan = (t) => { const app = apps[/^open (\w+)$/i.exec(t)?.[1]?.toLowerCase()]; return app ? { calls: [{ name: "show_app", args: { app } }] } : null; };
  const opens = (t) => placesIn(t, plan).map((p) => p.open);
  for (const t of ["Open notes, no reminders.", "Open notes, no, reminders.", "Open notes. No, reminders.", "Open notes, I mean reminders."]) assert.deepEqual(opens(t), ["Reminders"], t);
  assert.deepEqual(opens("Open notes, no pictures."), ["Notes"]); // "no" that leaves something out
});
