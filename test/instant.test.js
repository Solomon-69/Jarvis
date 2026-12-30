// Instant actions (src/agent/instant.js): plain requests run without a model, everything else goes to the brain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { instantPlan } from "../src/agent/instant.js";
import { InstantBrain } from "../src/agent/instant-brain.js";
import { evaluate, spokenSum } from "../src/agent/math.js";
import { paneId, runMacSettings } from "../src/agent/native-tools/macsettings.js";
import { runNotes } from "../src/agent/native-tools/notes.js";

const APPS = ["Calculator", "Notes", "Safari", "Google Chrome", "System Settings", "Mail"];
const find = (n) => APPS.find((a) => a.toLowerCase() === String(n).trim().toLowerCase()) ?? null;
const plan = (t) => instantPlan(t, { find, os: "darwin" });
const calls = (t) => plan(t)?.rounds.flat().map((c) => [c.name, c.args]);

test("spoken sums become plain expressions", () => {
  for (const [said, expr, value] of [["add 12 and 44", "12+44", 56], ["128 times 36", "128*36", 4608], ["add twelve and forty four", "12+44", 56],
    ["subtract 5 from 20", "20-5", 15], ["divide 144 by 12", "144/12", 12], ["15% of 80", "15/100*80", 12], ["1,024 multiplied by 1,024", "1024*1024", 1048576],
    ["15 times 12 and then take away 30", "15*12=-30", 150], ["5 plus 3 then times 2", "5+3=*2", 16], ["two hundred and five plus one", "205+1", 206], ["0.1 plus 0.2", "0.1+0.2", 0.3]]) {
    assert.equal(spokenSum(said), expr, said);
    assert.equal(evaluate(expr), value, expr);
  }
  for (const s of ["add milk and eggs", "call 0612345678", "chapter 12", "process.exit(1)"]) assert.equal(spokenSum(s), null, s);
  assert.equal(evaluate("1/0"), null);
});

test("plain requests become tool calls", () => {
  assert.deepEqual(calls("Open Calculator and add 12 and 44").at(-1), ["type_text", { app: "Calculator", text: "12+44=" }]);
  assert.deepEqual(calls("In Calculator, work out 15 times 12 and then take away 30, and tell me the answer shown").at(-1), ["type_text", { app: "Calculator", text: "15*12=-30=" }]);
  assert.deepEqual(calls("turn on dark mode, please"), [["mac", { do: "control", what: "dark mode", state: "on" }]]);
  assert.deepEqual(calls("turn off dark mode"), [["mac", { do: "control", what: "dark mode", state: "off" }]]);
  assert.deepEqual(calls("set the volume to 30%"), [["mac_settings", { volume: "30" }]]);
  assert.deepEqual(calls("open wifi settings"), [["mac_settings", { page: "wifi" }]]);
  assert.deepEqual(calls("open Notes and write call mum and dad"), [["new_note", { text: "call mum and dad" }]]);
  assert.deepEqual(calls("open Safari and search for the weather in Paris"), [["open_app", { app: "Safari", search: "the weather in Paris" }]]);
  assert.deepEqual(calls("go to bbc.co.uk"), [["open_app", { app: "browser", url: "https://bbc.co.uk" }]]);
  assert.deepEqual(calls("open Notes and Mail"), [["open_app", { app: "Notes" }], ["open_app", { app: "Mail" }]]);
});

test("anything the patterns do not take whole goes to the brain", () => {
  for (const t of ["open Notes and delete the last note", "delete my notes", "pay for my order", "rename the screenshots by date", "close all tabs",
    "open Notfound", "send Anna a message saying hi", "open Mail and reply to Anna", ""]) assert.equal(plan(t), null, t);
});

test("the scripted planner hands over calls, then answers; a failure goes to the built-in brain or is said", async () => {
  const p = plan("Open Calculator and add 12 and 44");
  const b = new InstantBrain(p);
  const got = [];
  const messages = [];
  const turn = () => b.turn({ messages, onToolCall: (c) => got.push(c.function.name) });
  await turn();
  messages.push({ role: "tool", content: "ok: Calculator is running" });
  await turn();
  messages.push({ role: "tool", content: "ok: pressed" }, { role: "tool", content: "ok: typed\n12+44\n5\u200e6" });
  assert.equal((await turn()).text, "12 + 44 = 56, in Calculator.");
  assert.deepEqual(got, ["open_app", "press_key", "type_text"]);

  const failing = (next) => new InstantBrain(plan("mute"), { next });
  const run = async (x) => { await x.turn({ messages: [], onToolCall() {} }); return x.turn({ messages: [{ role: "tool", content: "error: no sound" }] }); };
  assert.equal((await run(failing(() => null))).text, "NOT DONE: no sound.");
  assert.equal((await run(failing(() => ({ name: "m", model: "m", turn: async () => ({ text: "took over" }) })))).text, "took over");
});

test("mac_settings: page names and volume", async () => {
  assert.equal(paneId("the Wi-Fi settings"), "com.apple.wifi-settings-extension");
  assert.equal(paneId("Privacy & Security"), "com.apple.settings.PrivacySecurity.extension");
  assert.equal(paneId("nonsense"), null);
  assert.match((await runMacSettings({ volume: "300" }, { run: async () => "" })).text, /^error/);
});

test("a note that is described is written by Claude, one that is dictated is taken down", () => {
  for (const said of ["Make a note called Yorkshire Trains with the three journeys and what they cost altogether.", "Make a note with all the names from the table", "Make a note called Kitchen papers with a line for each file that's still there, and what it's about", "Make a note with a short summary of this page", "Create a note called Rome with what we need for the trip", "Make a new note with my flight times", "Now write a note called Hut Weekend that says who has to give how much to whom, so that everybody is even.", "Make a note saying when the trains leave"]) assert.equal(instantPlan(said, { find: (n) => n }), null, said);
  assert.equal(calls("Make a note saying the plumber comes at nine")[0][1].text, "the plumber comes at nine");
  assert.equal(calls("Make a note called Milk with the words two litres, not one")[0][1].text, "Milk\ntwo litres, not one");
});

test("new_note makes its own note, escapes the text and reads it back", async () => {
  let script = "";
  const run = async (_cmd, args) => { script = args.join(" "); return "x-coredata://1\na < b & c"; };
  const r = await runNotes({ text: "a < b & c" }, { run });
  assert.match(script, /make new note with properties/);
  assert.match(script, /a &lt; b &amp; c/);
  assert.match(r.text, /^ok/);
  assert.match((await runNotes({ text: "something else" }, { run })).text, /does not read back/);
});

test("the bar's own settings are not something the user pointed at, and a readable take needs no model", async () => {
  const { pointed, readsAsRequest } = await import("../src/agent/instant.js");
  assert.equal(pointed({ pointer: { x: 1, y: 2 }, point: { shots: false } }), false);
  assert.equal(pointed({ point: { batch: "b1" } }), true);
  assert.equal(pointed({ point: { marks: [{ n: 1 }] } }), true);
  const runs = { brains: {}, rt: { cfg: { agent: {} } } }, was = process.env.OPENSKYDIVE_INSTANT;
  process.env.OPENSKYDIVE_INSTANT = "1";
  try {
    assert.equal(readsAsRequest(runs, "Open calculator and add 12 and 44"), process.platform === "darwin");
    assert.equal(readsAsRequest(runs, "I told her we would be late again"), false);
    assert.equal(readsAsRequest({ ...runs, rt: { cfg: { agent: { instant: false } } } }, "Open calculator and add 12 and 44"), false);
  } finally { if (was !== undefined) process.env.OPENSKYDIVE_INSTANT = was; }
});

test("your sounds are Jarvis's voice, the sound is the Mac's", () => {
  const first = (t) => instantPlan(t, { find: () => null, os: "darwin" })?.rounds[0][0];
  assert.deepEqual(first("Turn off your sounds."), { name: "change_settings", args: { speak_replies: false } }); assert.deepEqual(first("Turn your voice on again."), { name: "change_settings", args: { speak_replies: true } });
  assert.deepEqual(first("Turn off the sound."), { name: "mac_settings", args: { volume: "mute" } });
});

test("a correction skips no song, and to update a page is work on it", () => {
  for (const t of ["not this one", "update this page", "move it to the left a bit"]) assert.equal(instantPlan(t, { find: () => null, os: "darwin" }), null, t);
});

test("an unmute that macOS turns back is set once more, and a newer wish ends the watch", async () => {
  const seen = [], run = async (_c, args) => { const s = String(args.join(" ")); seen.push(s); return /return/.test(s) ? "19,false" : ""; };
  assert.match((await runMacSettings({ volume: "unmute" }, { run, said: [] })).text, /ok: the volume is 19%/);
  await new Promise((r) => setTimeout(r, 330));
  assert.ok(seen.some((s) => /is true then set volume without output muted/.test(s)));
  await runMacSettings({ volume: "mute" }, { run, said: [] }); const n = seen.length;
  await new Promise((r) => setTimeout(r, 600));
  assert.ok(seen.slice(n).length && seen.slice(n).every((s) => /is false then set volume with output muted/.test(s)));
});
