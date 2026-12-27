// Lists to tick off in Notes (src/rules/checklist.js): real circles are made by hand, and a script never writes into a note that has them.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { boxSteps, hasBoxes, spoiltByScript } from "../src/rules/checklist.js";
import { setScriptGate } from "../src/agent/native-tools/may-script.js";
import { quickest } from "../src/fast/quickest.js";
import { instantPlan } from "../src/agent/instant.js";

afterEach(() => setScriptGate(null));
const mac = { skip: process.platform !== "darwin" };
const fake = () => { const acts = []; return { acts, rt: { log() {}, engine: { x: {} } }, execute: async (n, a) => { if (n === "act") acts.push(...a.steps); return { content: [{ type: "text", text: n === "act" ? '{"state":"1 text area"}' : "ok" }] }; } }; };

test("lines with a box become a real checklist, ticked ones are ticked, and the title stays a title", () => {
  assert.deepEqual(boxSteps("Market\n☐ Bread\n☑ Tulips\n☐ Coffee"), [{ type: "Market\n" }, { key: "cmd+shift+l" }, { type: "Bread\nTulips" }, { key: "cmd+shift+u" }, { type: "\nCoffee" }]);
  assert.deepEqual(boxSteps("- [ ] Batteries", true), [{ type: "Batteries" }]);
  assert.deepEqual(boxSteps("milk\n\neggs", true), [{ type: "milk\neggs" }]);
  assert.equal(hasBoxes("Milk\nBread - two"), false); assert.equal(hasBoxes("List\n[x] Milk"), true);
});
test("a new note with boxes is written by the hand even where a script is allowed", mac, async () => {
  setScriptGate(async () => "yes"); const run = fake(); let scripts = 0;
  await quickest(run, "new_note", { text: "Market\n☐ Bread" }, async () => { scripts++; return { text: "ok" }; });
  assert.equal(scripts, 0); assert.ok(run.acts.some((s) => s.key === "cmd+shift+l"));
});
test("a note with a list, a table or a picture is never rewritten by a script: the hand adds at its end", mac, async () => {
  assert.ok(spoiltByScript("<div>a</div><ul><li>b</li></ul>")); assert.ok(spoiltByScript("<div>a</div>", 1)); assert.ok(!spoiltByScript("<div>a</div>"));
  const run = fake(), r = await quickest(run, "notes", { add_to: "Market", text: "Batteries" }, async () => ({ text: "error: a list", hand: { job: "add_to_note", title: "Market", text: "Batteries", inList: true } }));
  assert.match(r.text, /^ok: added/); assert.deepEqual(run.acts.slice(1), [{ key: "cmd+down" }, { type: "\n" }, { type: "Batteries" }]);
});
test("a note that was only named for an addition may be written in for a moment, not for hours", async () => {
  const { isOwnNote, passNote, rememberNote } = await import("../src/rules/own-files.js"), now = Date.now(), text = "Holiday list\nTent\nTorch";
  passNote(text, now); assert.ok(isOwnNote(text, now + 5000)); assert.ok(!isOwnNote(text, now + 20_000));
  rememberNote("My own\nMilk", now); passNote("My own\nMilk", now); assert.ok(isOwnNote("My own\nMilk", now + 3600_000));
});
