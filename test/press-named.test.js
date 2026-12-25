// Controls pressed by their name (press_named) and the plain requests that lead there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickNamed, pickSwitch, runPressNamed } from "../src/agent/native-tools/press-named.js";
import { nativeTools, isNativeTool } from "../src/agent/native-tools/index.js";
import { instantPlan } from "../src/agent/instant.js";

const AX = ["0 standard window Bench", "\t1 button Pay now", "\t2 button Save", "\t3 button Description: Share, ID: s, Secondary Actions: Show Menu", "\t4 button (disabled) Print", "\t5 button Open", "\t6 link Open"].join("\n");
const SOUND = (v) => ["\t149 text Value: Play sound on startup", "\t150 switch ID: Startup, Value: 1", "\t153 text Value: Play feedback when volume is changed", `\t154 switch ID: Volume, Value: ${v}`, "\t155 text Value: Lonely words", "\t156 text Value: Other", "\t157 switch ID: Other, Value: 0"].join("\n");

test("one clear match is pressed, anything else is an error", () => {
  assert.equal(pickNamed(AX, "save").hit.index, 2);
  assert.equal(pickNamed(AX, "Share").hit.index, 3);
  assert.match(pickNamed(AX, "Print").error, /cannot be pressed/);
  assert.match(pickNamed(AX, "Open").error, /2 controls/);
  assert.match(pickNamed(AX, "Sav").error, /nothing here/);
});

test("a switch is found by the words beside it, never the next setting's", () => {
  assert.equal(pickSwitch(SOUND(0), "play feedback when volume is changed").index, 154);
  assert.equal(pickSwitch(SOUND(0), "Lonely words"), null);
});

test("a switch is pressed only when it is not there yet, and read back", async () => {
  let v = 0; const plans = [];
  const rt = { engine: { x: { ax: async () => SOUND(v) }, plan: async (p) => { plans.push(p); v = 1 - v; return { ok: true }; } } };
  const go = (on) => runPressNamed({ page: "sound", name: "Play feedback when volume is changed", on }, { rt, run: async () => "" });
  assert.match((await go(true)).text, /^ok: .* is now on/);
  assert.match((await go(true)).text, /^ok: .* is already on/);
  assert.deepEqual(plans, [{ app: "com.apple.systempreferences", steps: [{ click: 154 }] }]);
});

test("a press the rules refuse is reported, not hidden", async () => {
  const rt = { engine: { x: { ax: async () => AX }, plan: async () => ({ ok: false, failed: { error: "rule: it never pays or buys" } }) } };
  assert.match((await runPressNamed({ app: "Bench", name: "Pay now" }, { rt })).text, /^error: rule: it never pays/);
});

test("plain requests reach it, unclear ones do not, and no model is offered it", () => {
  const find = (n) => ["Pages", "Calculator"].find((a) => a.toLowerCase() === String(n).trim().toLowerCase()) ?? null;
  const calls = (t) => instantPlan(t, { find, os: "darwin" })?.rounds.flat().map((c) => [c.name, c.args]);
  for (const t of ["click Save in Pages", "In Pages, click the Save button", "press the “Save” button in the Pages app"]) assert.deepEqual(calls(t), [["press_named", { app: "Pages", name: "Save" }]], t);
  assert.deepEqual(calls("turn on play sound on startup in sound settings"), [["press_named", { page: "sound", name: "play sound on startup", on: true }]]);
  assert.deepEqual(calls("in sound settings, turn off play sound on startup"), [["press_named", { page: "sound", name: "play sound on startup", on: false }]]);
  assert.equal(calls("press the enter key in Pages"), undefined);
  assert.equal(calls("click the first link in Pages"), undefined);
  assert.equal(isNativeTool("press_named"), true);
  assert.ok(!nativeTools("darwin").some((t) => t.function.name === "press_named"));
});

test("a rule's no ends the request without asking a model", async () => {
  const { InstantBrain } = await import("../src/agent/instant-brain.js");
  let asked = 0;
  const b = new InstantBrain({ rounds: [[{ name: "press_named", args: {} }]], check: () => ({ ok: true, text: "Done." }) }, { next: () => { asked++; return null; } });
  await b.turn({ messages: [] });
  const r = await b.turn({ messages: [{ role: "tool", content: "error: rule: pressing “Pay now” was left out: it never pays or buys" }] });
  assert.match(r.text, /^NOT DONE: .*never pays or buys\.$/);
  assert.equal(asked, 0);
});

test("an answer does not carry the tool argument's name a small model wrote in front of it", async () => {
  const { stripThought } = await import("../src/agent/chat.js");
  assert.equal(stripThought("done_message: Renamed 3 files."), "Renamed 3 files.");
  assert.equal(stripThought("<thought>x</thought>Done."), "Done.");
});
