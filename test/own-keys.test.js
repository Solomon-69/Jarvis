// The end of a page in Apple's writing apps is cmd+Down (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ownKey } from "../src/fast/own-keys.js";
import { fastStep } from "../src/fast/steps.js";

test("cmd+end goes to the end of the page in TextEdit, and stays what it is in Word", () => {
  assert.deepEqual(ownKey({ key: "cmd+end" }, "TextEdit"), { key: "cmd+down" });
  assert.deepEqual(ownKey({ key: "shift+cmd+home", repeat: 1 }, "Notes"), { key: "shift+cmd+up", repeat: 1 });
  assert.deepEqual(ownKey({ key: "ctrl+end" }, "TextEdit"), { key: "cmd+down" });
  assert.deepEqual(ownKey({ key: "cmd+end" }, "Microsoft Word"), { key: "cmd+end" });
  assert.deepEqual(ownKey({ key: "end" }, "TextEdit"), { key: "end" });
  assert.deepEqual(ownKey({ type: "end" }, "TextEdit"), { type: "end" });
});

test("cmd++ is the plus key, in every app", () => {
  assert.deepEqual(ownKey({ key: "cmd++", repeat: 6 }, "TextEdit"), { key: "cmd+plus", repeat: 6 });
  assert.deepEqual(ownKey({ key: "cmd+shift++" }, "Safari"), { key: "cmd+shift+plus" });
  assert.deepEqual(ownKey({ key: "+" }, "Calculator"), { key: "plus" });
  assert.deepEqual(ownKey({ key: "cmd+a" }, "Safari"), { key: "cmd+a" });
});

test("a box of TextEdit's bar that did not take the click gets no text: the page would be replaced", async () => {
  const run = async (target) => { const did = []; const x = { click: async () => did.push("click"), key: async (a, k) => did.push(k), typeTarget: async () => target };
    const out = await fastStep({ x }, "TextEdit", { type: "24", into: "font size", replace: true }, { target: async () => 7, on: async () => {} }).catch((e) => e.message); return [did.join(" "), out]; };
  assert.match((await run({ focused_role: "AXTextArea", source: "focused", role: "AXTextArea" })).join(" "), /^click the box did not take the click/);
  assert.deepEqual(await run({ focused_role: "AXTextField", source: "clicked", role: "AXComboBox" }), ["click cmd+a", null]);
  assert.deepEqual(await run({ focused_role: "AXTextArea", source: "clicked", role: "AXTextArea" }), ["click cmd+a", null]);
});

test("full screen by menu or key waits for the window; without that switch the app's own command is used", async () => {
  const run = async (step, reply) => { const did = [], x = { op: async (o, a) => { did.push([o, a.toggle ?? a.on]); return reply; }, menu: async (a, path) => { did.push(path.at(-1)); return {}; }, key: async (a, k) => did.push(k) };
    const out = await fastStep({ x }, "Maps", ownKey(step, "Maps"), { target: async () => 1, on: async () => {} }).catch((e) => `error ${e.message}`); return [did, out]; };
  assert.deepEqual(await run({ menu: "View > Enter Full Screen" }, { ok: true, was: false, on: true }), [[["fullscreen", true]], "the window fills the screen"]);
  assert.deepEqual(await run({ menu: "Présentation > Quitter le mode plein écran" }, { ok: true, was: true, on: false }), [[["fullscreen", false]], "the window is out of full screen"]);
  assert.deepEqual(await run({ key: "cmd+ctrl+f" }, { ok: true, was: true, on: false }), [[["fullscreen", true]], "the window is out of full screen"]);
  assert.deepEqual(await run({ key: "ctrl+cmd+f" }, { ok: false, why: "no window" }), [[["fullscreen", true], "ctrl+cmd+f"], "pressed ctrl+cmd+f"]);
  assert.match((await run({ menu: "View > Exit Full Screen" }, { ok: false, was: true, why: "the window is still full screen" }))[1], /^error the window is still/);
  assert.equal((await run({ menu: "View > Exit Full Screen" }, { ok: false, why: "no switch" }))[0].at(-1), "Exit Full Screen");
});
