import { test } from "node:test";
import assert from "node:assert/strict";
import { mayScript, setScriptGate, targetsOf } from "../src/agent/native-tools/may-script.js";

const quick = { open: async () => {}, wait: 1 };

test("the apps a script talks to are found, without the ones asked for at the first start", () => {
  assert.deepEqual(targetsOf(`tell application id "com.apple.Numbers"\nend tell\ntell application "System Events" to x\nApplication("Calendar").calendars()`), ["com.apple.Numbers", "Calendar"]);
});

test("a box of macOS is raised once and never waited for; the task goes on on the screen", async () => {
  const calls = [];
  setScriptGate(async (app, { ask }) => { calls.push(ask); return ask ? new Promise(() => {}) : "ask"; });
  const t0 = Date.now();
  await assert.rejects(mayScript(`tell application "Numbers" to activate`, quick), /That box is theirs.*on the screen/s);
  assert.ok(Date.now() - t0 < 200);
  assert.deepEqual(calls, [false, true]);
});

test("an app that is allowed is asked about once; one that is not running is opened to be asked about", async () => {
  let n = 0; const opened = [];
  setScriptGate(async () => (++n === 1 ? "off" : "yes"));
  await mayScript(`tell application "Pages" to activate`, { ...quick, open: async (a) => opened.push(a) });
  await mayScript(`tell application "Pages" to activate`, quick);
  assert.equal(n, 2); assert.deepEqual(opened, ["Pages"]);
  setScriptGate(async () => "no");
  await assert.rejects(mayScript(`tell application "Pages" to activate`, quick), /Automation/);
  setScriptGate(async () => "off");
  await mayScript(`tell application id "com.apple.Numbers" to activate`, { open: async () => { throw new Error("no such app"); }, wait: 5000 });
  setScriptGate(null);
});
