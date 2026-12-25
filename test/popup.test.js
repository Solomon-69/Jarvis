// macOS pop-ups (system_popup) and apps macOS blocked (open_blocked_app), with a fake executor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decide, settlePopups } from "../src/agent/popups.js";
import { logPopup } from "../src/agent/popup-log.js";
import { popupNote, runPopup } from "../src/agent/native-tools/popup.js";
import { runBlockedApp } from "../src/agent/native-tools/blocked-app.js";
import { instantPlan } from "../src/agent/instant.js";
import { guardInputs } from "../src/executor/guard.js";
import { rulesOf, withRules } from "../src/rules/index.js";

const HOST = "com.apple.UserNotificationCenter", TEAM = "TEAM123456";
const box = (more = {}) => ({ id: "7-abc", app: "org.example.tool", name: "Tool", kind: "app", signer: TEAM, title: "", text: "A new version is available.", buttons: ["Update", "Not Now"], ...more });
const fake = (first) => {
  let open = [first];
  const pressed = [];
  const x = { popups: async () => open, popupPress: async (_a, _p, b) => { pressed.push(b); open = []; return { result: "closed" }; } };
  return { rt: { engine: { x: guardInputs(x, { resolve: null, notice: false }) } }, pressed };
};
const press = (f, button, said, run) => withRules(rulesOf([said], run), () => runPopup({ action: "press", button }, f));
const quiet = { log() {} };

test("a box of macOS is never pressed, not even its No, whatever the user said", async () => {
  for (const button of ["Allow", "yes", "no", "Don’t Allow"]) {
    const f = fake(box({ app: HOST, kind: "system", signer: "apple", text: "“Zoom” would like to access the microphone.", buttons: ["Allow", "Don’t Allow"] }));
    assert.match((await press(f, button, "allow it")).text, /only the user can answer/);
    await assert.rejects(f.rt.engine.x.popupPress("Zoom", { app: HOST, text: "", buttons: ["Allow"] }, "Allow"));
    assert.deepEqual(f.pressed, []);
  }
});

test("a password window is only named", async () => {
  const f = { rt: { engine: { x: { popups: async () => [{ app: "com.apple.SecurityAgent", password: true }] } } } };
  assert.match((await runPopup({ action: "press", button: "OK" }, f)).text, /^error: only the user can answer/);
  assert.match(popupNote([{ app: HOST, kind: "system", text: "Q?", buttons: ["OK"] }]), /only the user can answer it: “Q\?” Buttons: \[OK\]/);
  assert.equal(popupNote([]), "");
});

test("the rulebook: what is pressed alone, asked about, handed over and left", () => {
  const how = (more) => { const d = decide(box(more)); return d.button ? `${d.how} ${d.button}` : d.how; };
  assert.equal(how({}), "auto Not Now");
  assert.equal(how({ text: "The film was exported.", buttons: ["OK"] }), "auto OK");
  assert.equal(how({ text: "Rate this app", buttons: ["Rate", "Remind Me Later", "No, Thanks"] }), "leave", "two ways out: not clear which");
  assert.equal(how({ signer: "" }), "leave", "nobody signed it");
  assert.equal(how({ kind: "floating" }), "leave", "not the app of the task");
  assert.equal(how({ text: "Save the drawing?", buttons: ["Save", "Cancel", "Don’t Save"] }), "ask");
  assert.equal(how({ text: "Send the report?", buttons: ["Send"] }), "ask", "one button, but it sends");
  assert.equal(how({ text: "Where should it go?", buttons: ["Cancel", "Save"] }), "leave");
  assert.equal(how({ app: "com.anthropic.claudefordesktop", text: "Allow Claude to run this command?", buttons: ["Deny", "Allow once"] }), "hand");
  assert.equal(how({ kind: "system" }), "hand");
  assert.equal(how({ password: true }), "hand");
});

test("an offer is closed by itself, once, and the agent is told", async () => {
  const f = fake(box()), seen = await settlePopups(f.rt.engine.x, "Tool", quiet);
  assert.deepEqual(f.pressed, ["Not Now"]);
  assert.match(popupNote(seen.open, seen.did), /closed by themselves: “A new version is available\.”: pressed “Not Now”, closed/);
  let n = 0;
  const stubborn = { popups: async () => [box()], popupPress: async () => { n++; return { result: "open" }; } };
  await settlePopups(stubborn, "Tool", quiet);
  assert.equal(n, 1);
});

test("a box that changed between reading and pressing is not pressed", async () => {
  const x = { popups: async () => [box()], popupPress: async () => ({ result: "changed" }) };
  assert.match((await runPopup({ action: "press", button: "Not Now" }, { rt: { engine: { x } } })).text, /it changed before the press/);
});

test("replacing a file goes through the card", async () => {
  const replace = box({ text: "“a.txt” already exists. Do you want to replace it?", buttons: ["Cancel", "Replace"] }), asked = [];
  const no = fake(replace), yes = fake(replace);
  await assert.rejects(press(no, "Replace", "save it", { askPerson: async (q) => { asked.push(q.rule); return "no"; } }), /said no/);
  assert.deepEqual([no.pressed, asked], [[], ["replace"]]);
  assert.match((await press(yes, "Replace", "save it", { askPerson: async () => "yes" })).text, /^ok: pressed “Replace”/);
});

test("every pop-up is written down once", () => {
  const file = join(mkdtempSync(join(tmpdir(), "popups-")), "popups.jsonl");
  for (let i = 0; i < 3; i++) logPopup(box(), { how: "auto", button: "Not Now", why: "an offer", result: "closed" }, { file });
  logPopup({ app: "com.apple.SecurityAgent", password: true, text: "secret" }, { how: "hand", result: "left" }, { file });
  const lines = readFileSync(file, "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(lines.length, 2);
  assert.deepEqual([lines[0].signer, lines[0].button, lines[0].decision, lines[0].result, lines[1].text], [TEAM, "Not Now", "auto", "closed", ""]);
});

test("an app macOS blocked: its page is opened, the press is the user's", async () => {
  const x = { popups: async () => [], ax: async () => "0 window\n\t1 text Value: “Other” was blocked to protect your Mac.\n\t2 button Description: Open Anyway" };
  const go = (app) => runBlockedApp({ app }, { rt: { engine: { x } }, run: async () => "" });
  assert.match((await go("Tool")).text, /does not list “Tool” as blocked/);
  assert.match((await go("Other")).text, /Only the user may press “Open Anyway”/);
  const calls = (t) => instantPlan(t, { find: () => null, os: "darwin" })?.rounds.flat().map((c) => [c.name, c.args]);
  assert.deepEqual(calls("open Tool anyway"), [["open_blocked_app", { app: "Tool" }]]);
  assert.deepEqual(calls("press allow on the pop-up"), [["system_popup", { action: "press", button: "yes" }]]);
  assert.deepEqual(calls("don't allow it"), [["system_popup", { action: "press", button: "no" }]]);
  assert.equal(calls("allow Zoom to use my camera"), undefined);
});

test("a button the agent never read still gets its place on screen, so the pointer goes there", async () => {
  const { resolveStep } = await import("../src/step.js");
  const x = { elementCentre: async (app, want) => (want === 4 ? { point: [300, 200], label: "Allow" } : null) };
  const ev = await resolveStep(x, undefined, { app: "a", action: "click", label: "element 4" });
  assert.deepEqual([ev.point, ev.label], [[300, 200], "Allow"]);
});
