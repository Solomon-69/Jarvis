// Small things said plainly need no model (src/agent/native-tools/in-front.js).
import test from "node:test";
import assert from "node:assert/strict";
import { inFront, playerButton, runInFront } from "../src/agent/native-tools/in-front.js";
import { instantPlan } from "../src/agent/instant.js";

const find = (n) => ({ claude: "Claude", safari: "Safari", notes: "Notes" })[n.toLowerCase()] ?? null;
const plan = (t) => instantPlan(t, { find, os: "darwin" })?.rounds.flat().map((c) => c.args.button ?? c.args.action ?? c.args.app) ?? null;

test("what people say most is done at once", () => {
  for (const [t, want] of [["Oh hey Jarvis, go back to Claude.", ["Claude"]], ["Java scroll scroll up.", ["scroll_up"]], ["Make it full screen.", ["full_screen"]], ["close this tab", ["close_tab"]],
    ["close this tab and go back to Claude", ["close_tab", "Claude"]], ["scroll down a bit", ["scroll_down"]], ["go back", ["back"]], ["pause the video", ["pause"]], ["refresh the page", ["reload"]],
    ["press allow. on the page box to find devices on local networks pop up", ["yes"]], ["exit full screen", ["leave_full_screen"]], ["go to the next tab", ["next_tab"]]]) assert.deepEqual(plan(t), want, t);
});

test("what needs a mind goes to the brain", () => {
  for (const t of ["go back to that Tesla video", "scroll down until you see the price", "close this tab and go back to that Tesla video", "play something relaxing", "go to the shops tomorrow", "undo the changes in my essay", "java tutorial for beginners", "back up my photos"]) assert.equal(plan(t), null, t);
});

test("the player's own button is pressed; without one the window goes full screen", async () => {
  const ax = "1 window YouTube\n\t2 button Description: Play\n\t3 button Description: Full screen (f)\n\t4 button Full screen videos near you";
  assert.equal(playerButton(ax, /^full ?screen/i), 3);
  const did = [], x = { ax: async () => ax, click: async (a, i) => did.push(i), key: async (a, k) => did.push(k), scroll: async (...a) => did.push(a[2]) }, go = (action, o = {}) => runInFront({ action, ...o }, { rt: { engine: { x } }, os: "darwin", front: async () => ({ bundle: "com.apple.Safari" }) });
  await go("full_screen"); await go("play"); await go("scroll_up"); await go("close_tab"); x.ax = async () => "1 window Doc"; await go("full_screen");
  assert.deepEqual(did, [3, 2, "up", "cmd+w", "ctrl+cmd+f"]); assert.match((await go("pause")).text, /^error/);
  assert.equal(inFront("make me a full screen of ideas"), null);
});
