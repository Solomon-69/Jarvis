// macOS pop-ups (system_popup) and apps macOS blocked (open_blocked_app), with a fake executor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { popupNote, runPopup } from "../src/agent/native-tools/popup.js";
import { runBlockedApp } from "../src/agent/native-tools/blocked-app.js";
import { instantPlan } from "../src/agent/instant.js";
import { guardInputs } from "../src/executor/guard.js";
import { rulesOf, withRules } from "../src/rules/index.js";

const HOST = "com.apple.UserNotificationCenter";
const fake = (buttons, text = "“Zoom” would like to access the microphone.") => {
  let open = [{ app: HOST, text, buttons }];
  const pressed = [];
  const x = {
    popups: async () => open, ax: async () => ["0 system dialog", ...buttons.map((b, i) => `\t${i + 1} button ${b}, ID: b${i}`)].join("\n"),
    probe: async (_a, i) => ({ bundle_id: HOST, role: "AXButton", labels: [buttons[i - 1]], dialog: text }),
    click: async (_a, i) => { pressed.push(buttons[i - 1]); open = []; },
  };
  return { rt: { engine: { x: guardInputs(x, { resolve: null, notice: false }) } }, pressed };
};
const press = (f, button, said) => withRules(rulesOf([said]), () => runPopup({ action: "press", button }, f));

test("yes and no find the right button, whatever it is called", async () => {
  for (const [buttons, yes, noB] of [[["Allow Full Access", "Don’t Allow"], "Allow Full Access", "Don’t Allow"], [["Don’t Allow", "OK"], "OK", "Don’t Allow"], [["Cancel", "Open"], "Open", "Cancel"]]) {
    const a = fake(buttons), b = fake(buttons);
    assert.match((await press(a, "yes", "allow it")).text, /^ok: pressed/);
    assert.match((await press(b, "no", "no thanks")).text, /^ok: pressed/);
    assert.deepEqual([a.pressed, b.pressed], [[yes], [noB]]);
  }
});

test("yes is refused when the user did not ask for it", async () => {
  const f = fake(["Allow", "Don’t Allow"]);
  await assert.rejects(press(f, "Allow", "open Zoom"), /rule: pressing “Allow”/);
  assert.deepEqual(f.pressed, []);
});

test("a password window is only named", async () => {
  const f = { rt: { engine: { x: { popups: async () => [{ app: "com.apple.SecurityAgent", password: true }] } } } };
  assert.match((await runPopup({ action: "press", button: "OK" }, f)).text, /^error: .*only the user can answer that/);
  assert.match(popupNote([{ app: HOST, text: "Q?", buttons: ["OK"] }]), /pop-up is open in front: “Q\?” Buttons: \[OK\]/);
  assert.equal(popupNote([]), "");
});

test("an app macOS does not list as blocked is said so, and the words reach the right tool", async () => {
  const x = { popups: async () => [], ax: async () => "0 window\n\t1 text Value: “Other” was blocked to protect your Mac.\n\t2 button Description: Open Anyway" };
  assert.match((await runBlockedApp({ app: "Tool" }, { rt: { engine: { x } }, run: async () => "" })).text, /does not list “Tool” as blocked/);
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
