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
const press = (f, button, said) => withRules(rulesOf([said]), () => runPopup({ action: "press", button }, f));
const quiet = { log() {} };

test("a box of macOS: yes when the user's words ask for it, no always", async () => {
  const zoom = box({ app: HOST, kind: "system", signer: "apple", text: "“Zoom” would like to access the microphone.", buttons: ["Allow", "Don’t Allow"] });
  const yes = fake(zoom), no = fake(zoom), unasked = fake(zoom);
  assert.match((await press(yes, "yes", "open Zoom and allow the microphone")).text, /^ok: pressed/);
  assert.match((await press(no, "no", "open Zoom")).text, /^ok: pressed/);
  await assert.rejects(press(unasked, "Allow", "open Zoom"), /rule: pressing “Allow”/);
  assert.deepEqual([yes.pressed, no.pressed, unasked.pressed], [["Allow"], ["Don’t Allow"], []]);
});

test("a password window is only named", async () => {
  const f = { rt: { engine: { x: { popups: async () => [{ app: "com.apple.SecurityAgent", password: true }] } } } };
  assert.match((await runPopup({ action: "press", button: "OK" }, f)).text, /^error: only the user can answer/);
  assert.match(popupNote([{ app: HOST, kind: "system", text: "Q?", buttons: ["OK"] }]), /open in front: “Q\?” Buttons: \[OK\]/);
  assert.equal(popupNote([]), "");
});

test("the rulebook: what is pressed alone, handed over and left", () => {
  const how = (more) => { const d = decide(box(more)); return d.button ? `${d.how} ${d.button}` : d.how; };
  assert.equal(how({}), "auto Not Now");
  assert.equal(how({ text: "The film was exported.", buttons: ["OK"] }), "auto OK");
  assert.equal(how({ text: "Rate this app", buttons: ["Rate", "Remind Me Later", "No, Thanks"] }), "leave", "two ways out: not clear which");
  assert.equal(how({ signer: "" }), "leave", "nobody signed it");
  assert.equal(how({ kind: "floating" }), "leave", "not the app of the task");
  assert.equal(how({ text: "Save the drawing?", buttons: ["Save", "Cancel", "Don’t Save"] }), "leave");
  assert.equal(how({ text: "Send the report?", buttons: ["Send"] }), "leave", "one button, but it sends");
  assert.equal(how({ text: "Where should it go?", buttons: ["Cancel", "Save"] }), "leave");
  assert.equal(how({ app: "com.anthropic.claudefordesktop", text: "Allow Claude to run this command?", buttons: ["Deny", "Allow once"] }), "hand");
  assert.equal(how({ kind: "system" }), "leave");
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

test("every pop-up is written down once", () => {
  const file = join(mkdtempSync(join(tmpdir(), "popups-")), "popups.jsonl");
  for (let i = 0; i < 3; i++) logPopup(box(), { how: "auto", button: "Not Now", why: "an offer", result: "closed" }, { file });
  logPopup({ app: "com.apple.SecurityAgent", password: true, text: "secret" }, { how: "hand", result: "left" }, { file });
  const lines = readFileSync(file, "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(lines.length, 2);
  assert.deepEqual([lines[0].signer, lines[0].button, lines[0].decision, lines[0].result, lines[1].text], [TEAM, "Not Now", "auto", "closed", ""]);
});

test("an app macOS blocked: one it does not list is said so", async () => {
  const x = { popups: async () => [], ax: async () => "0 window\n\t1 text Value: “Other” was blocked to protect your Mac.\n\t2 button Description: Open Anyway" };
  const go = (app) => runBlockedApp({ app }, { rt: { engine: { x } }, run: async () => "" });
  assert.match((await go("Tool")).text, /does not list “Tool” as blocked/);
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

test("a crash notice is ignored; a question about access never is", () => {
  const box = (text, buttons) => decide({ id: "1", app: "com.apple.UserNotificationCenter", kind: "system", signer: "apple", title: "", text, buttons });
  assert.deepEqual([box("Adobe Premiere quit unexpectedly.", ["Reopen", "Ignore", "Report…"]).how, box("Adobe Premiere quit unexpectedly.", ["Reopen", "Ignore", "Report…"]).button], ["auto", "Ignore"]);
  assert.notEqual(box("“claude” wants access to control “Numbers”.", ["Don’t Allow", "Allow"]).how, "auto");
});

test("a notification that went is looked for in Notification Centre, only when the person speaks of it, and it is closed again", async () => {
  const row = (text) => ({ kind: "banner", app: "com.apple.notificationcenterui", id: text, title: "", text, buttons: ["Show Details", "Close"], signer: "apple" });
  const make = () => {
    const log = []; let seen = false;
    const x = { notificationCenter: async (o) => { log.push(o ? "open" : "shut"); seen = o; return true; }, popups: async () => (seen ? [row("The race is on Friday"), row("Premiere runs in the background")] : []),
      popupPress: async (_a, p, b) => { log.push(`${b}: ${p.text}`); return { result: "closed" }; } };
    return { log, f: { rt: { engine: { x } } } };
  };
  const go = (m, said, args) => withRules(rulesOf([said]), () => runPopup(args, m.f));
  const one = make();
  assert.match((await go(one, "close the notification about Premiere", { action: "press", button: "Close" })).text, /2 notifications have that button/);
  assert.match((await go(one, "close the notification about Premiere", { action: "press", button: "Close", app: "premiere" })).text, /^ok: pressed/);
  assert.deepEqual(one.log, ["open", "shut", "open", "Close: Premiere runs in the background", "shut"]);
  const two = make();
  assert.match((await go(two, "make the title bold", { action: "read" })).text, /no notification is open/);
  assert.deepEqual(two.log, []);
});
