// Small things said plainly need no model (src/agent/native-tools/in-front.js).
import test from "node:test";
import assert from "node:assert/strict";
import { inFront, playerButton, runInFront } from "../src/agent/native-tools/in-front.js";
import { instantPlan } from "../src/agent/instant.js";

const find = (n) => ({ claude: "Claude", safari: "Safari", notes: "Notes" })[n.toLowerCase()] ?? null;
const plan = (t) => instantPlan(t, { find, os: "darwin" })?.rounds.flat().map((c) => c.args.button ?? c.args.action ?? c.args.app) ?? null;

test("what people say most is done at once", () => {
  for (const [t, want] of [["Oh hey Jarvis, go back to Claude.", ["Claude"]], ["Java scroll scroll up.", ["scroll_up"]], ["Make it full screen.", ["full_screen"]], ["Make this window full screen.", ["full_screen"]], ["close this tab", ["close_tab"]],
    ["close this tab and go back to Claude", ["close_tab", "Claude"]], ["scroll down a bit", ["scroll_down"]], ["go back", ["back"]], ["pause the video", ["pause"]], ["refresh the page", ["reload"]],
    ["press allow. on the page box to find devices on local networks pop up", ["yes"]], ["exit full screen", ["leave_full_screen"]], ["go to the next tab", ["next_tab"]]]) assert.deepEqual(plan(t), want, t);
});

test("what needs a mind goes to the brain", () => {
  for (const t of ["go back to that Tesla video", "scroll down until you see the price", "close this tab and go back to that Tesla video", "play something relaxing", "go to the shops tomorrow", "undo the changes in my essay", "java tutorial for beginners", "back up my photos"]) assert.equal(plan(t), null, t);
});

test("the player's own button is pressed; without one the window goes full screen", async () => {
  const ax = "1 window YouTube\n\t2 button Description: Play\n\t3 button Description: Full screen (f)\n\t4 button Full screen videos near you";
  assert.equal(playerButton(ax, /^full ?screen/i), 3);
  const did = [], x = { ax: async () => ax, click: async (a, i) => did.push(i), key: async (a, k) => did.push(k), scroll: async (...a) => did.push(a[2]) }, go = (action, o = {}) => runInFront({ action, ...o }, { rt: { engine: { x }, executor: { op: async (op, a) => { if (op === "fullscreen") did.push(`whole ${a.on}`); return { ok: true, was: false }; } } }, os: "darwin", front: async () => ({ bundle: "com.apple.Safari" }) });
  await go("full_screen"); await go("play"); await go("scroll_up"); await go("close_tab"); x.ax = async () => "1 window Doc"; await go("full_screen");
  assert.deepEqual(did, [3, 2, "up", "cmd+w", "whole true"]); assert.match((await go("pause")).text, /^error/);
  assert.equal(inFront("make me a full screen of ideas"), null);
});

test("a film is paused once: a player that hides its button by the space bar, a page by its button, and never the wrong way round", async () => {
  const keys = [], clicks = [], on = "pid 7(QuickTime Player): [0x1] 00:00:01 PreventUserIdleDisplaySleep named: \"x\"";
  const make = (ax) => ({ engine: { x: { key: async (_a, k) => keys.push(k), click: async (_a, i) => clicks.push(i), ax: async () => ax } } }), qt = async () => ({ bundle: "com.apple.QuickTimePlayerX" }), web = async () => ({ bundle: "com.apple.Safari" });
  const go = (action, front, ax, out) => runInFront({ action }, { rt: make(ax), os: "darwin", front, run: async () => out });
  assert.match((await go("pause", qt, "", on)).text, /^ok: Done/); assert.match((await go("pause", qt, "", "")).text, /is paused/);
  assert.match((await go("play", qt, "", "")).text, /^ok: Done/); assert.match((await go("play", qt, "", on)).text, /is playing/);
  assert.deepEqual(keys, ["space", "space"]);
  assert.match((await go("pause", web, "4 button Description: Play (k)")).text, /is paused/); assert.match((await go("pause", web, "4 button Description: Pause (k)")).text, /^ok: Done/);
  assert.deepEqual(clicks, [4]);
});

test("a new document and bold are one key", () => {
  for (const [t, a] of [["New document.", "new_document"], ["open a new file", "new_document"], ["make it bold", "bold"], ["make this italic", "italic"], ["underline that", "underline"]]) assert.equal(inFront(t.replace(".", ""))?.action, a, t);
  for (const t of ["make a new document about whales", "make it bolder", "open the new document"]) assert.equal(inFront(t), null, t);
});

test("a page that takes the key for itself is closed by its own button, and only what is gone counts as closed", async () => {
  const go = async ({ byKey, byButton, only = false, says = "closed" }) => {
    const did = []; let open = true;
    const look = async () => ({ windows: [{ id: 1, seen: open || !only, bundle: "com.apple.Safari" }], tabs: only ? [] : [...(open ? [{ window: 1, key: "a", active: true }] : []), { window: 1, key: "b", active: !open }] });
    const x = { key: async () => { did.push("key"); if (byKey) open = false; }, opened: { look, shut: async (o) => { did.push(o); if (byButton) open = false; return { said: { a: says } }; } } };
    return { did, ...(await runInFront({ action: "close_tab", app: "com.apple.Safari" }, { rt: { engine: { x } }, os: "darwin" })) };
  };
  let r = await go({ byKey: true }); assert.deepEqual(r.did, ["key"]); assert.match(r.text, /^ok/);
  r = await go({ byButton: true }); assert.deepEqual(r.did, ["key", { tabs: ["a"] }]); assert.match(r.text, /^ok/);
  r = await go({ byButton: true, only: true }); assert.deepEqual(r.did, ["key", { windows: [1] }]); assert.match(r.text, /^ok/);
  assert.match((await go({ says: "asks" })).text, /asks first/); assert.match((await go({ says: "stays" })).text, /^error/);
  // Safari with its box open answers no look: that is not "gone".
  let n = 0; const look = async () => { if (n++) throw new Error("timed out"); return { windows: [{ id: 1, seen: true, bundle: "com.apple.Safari" }], tabs: [] }; };
  const mute = await runInFront({ action: "close_tab", app: "com.apple.Safari" }, { rt: { engine: { x: { key: async () => {}, opened: { look, shut: async () => assert.fail("nothing is pressed under a box") } } } }, os: "darwin" });
  assert.match(mute.text, /asks first/);
});

test("back is for pages: where people write, its key would move their paragraph", async () => {
  const keys = [], rt = { engine: { x: { key: async (app, k) => keys.push([app, k]) } } }, at = (bundle) => ({ rt, os: "darwin", front: async () => ({ bundle }) });
  assert.match((await runInFront({ action: "back" }, at("com.apple.Notes"))).text, /^error: .*browser/);
  assert.match((await runInFront({ action: "back" }, at("com.apple.Safari"))).text, /^ok/);
  assert.match((await runInFront({ action: "back" }, at("com.apple.finder"))).text, /^ok/);
  assert.deepEqual(keys, [["com.apple.Safari", "cmd+["], ["com.apple.finder", "cmd+["]]);
});

test("the colon of “a note that says: …” is no part of the note", () => {
  for (const [t, want] of [["Make a new note that says: lightning is hot.", "lightning is hot"], ["Make a new note that says lightning is hot.", "lightning is hot"], ["Create a note that says, buy bread.", "buy bread"], ["Make a note: milk, eggs.", "milk, eggs"]])
    assert.equal(instantPlan(t, { find, os: "darwin" })?.rounds.flat()[0].args.text, want, t);
});
