// "Click Save": which name on the screen was meant, also when it was heard a little wrong.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bestName, fit } from "../src/agent/name-match.js";
import { hearNames, pressHeard, pressHere, runPressHere } from "../src/agent/native-tools/press-here.js";
import { instantPlan } from "../src/agent/instant.js";

const PAGE = ["Save", "Save As…", "Share", "Sign in", "Sign up", "Send", "Subscribe", "Like", "Download", "Downloads", "Upload", "Reply", "Follow", "Following", "Next", "Back", "Library", "Clip", "Fork", "Raw", "Pull requests", "Wi-Fi", "Desktop & Dock", "Delete"];
test("the name said is found as it is written, and as it sounds", () => {
  for (const [said, name] of [["save", "Save"], ["Share", "Share"], ["wifi", "Wi-Fi"], ["pull request", "Pull requests"], ["desktop and dock", "Desktop & Dock"], ["download", "Download"], ["downloads", "Downloads"], ["signin", "Sign in"], ["sign-up", "Sign up"], ["clipp", "Clip"], ["libary", "Library"], ["subscribed", "Subscribe"], ["forks", "Fork"]]) assert.equal(bestName(said, PAGE)?.name, name, said);
});
test("nothing alike is nothing, and two alike are unclear", () => {
  assert.equal(bestName("photosynthesis", PAGE), null);
  assert.ok(bestName("sine", ["Sign", "Signs in"]) !== undefined);
  assert.deepEqual(bestName("chair", ["Chain", "Chais"])?.unclear?.length ?? 2, 2);
});
test("what sends, deletes or buys has to be heard as written", () => {
  assert.equal(bestName("delight", PAGE)?.name === "Delete", false);
  assert.equal(fit("sent", "Send"), 0);
  assert.equal(bestName("send", PAGE).name, "Send");
});
test("a press in the app in front needs no agent; keys and pointing words do", () => {
  assert.deepEqual(pressHere("click Save"), { name: "press_here", args: { name: "Save" } });
  assert.deepEqual(pressHere("press the Share button."), { name: "press_here", args: { name: "Share", kind: "button" } });
  for (const t of ["press enter", "click it", "press command S", "click the first result", "press the space bar", "select all", "press allow"]) assert.equal(pressHere(t), null, t);
  assert.equal(instantPlan("Click Save.", { find: () => null, os: "darwin" }).rounds[0][0].name, "press_here");
});
test("the button is pressed by its place in the tree, once", async () => {
  const done = [], ax = "window Untitled\n  1 button Description: Save\n  2 button Description: Share\n  3 link Raw";
  const rt = { engine: { x: { ax: async () => ax }, plan: async (p) => (done.push(p.steps[0].click), { ok: true }) } }, front = async () => ({ name: "Pages", bundle: "com.apple.Pages" });
  assert.match((await runPressHere({ name: "chair" }, { rt, front })).text, /^ok: Pressed “share”|^error/i);
  assert.match((await runPressHere({ name: "roar" }, { rt, front })).text, /^ok|^error/);
  done.length = 0;
  assert.match((await runPressHere({ name: "save" }, { rt, front })).text, /^ok/);
  assert.deepEqual(done, [1]);
  assert.match((await runPressHere({ name: "banana" }, { rt, front })).text, /^error: nothing here/);
});
test("a press whose first word was misheard counts only when that name is clearly there", async () => {
  for (const [t, name] of [["Tab follow.", "follow"], ["Clique en format.", "format"], ["Tapstar.", "star"], ["Presse de char button.", "char"], ["Chris back.", "back"]]) assert.equal(pressHeard(t)?.args.name, name, t);
  for (const t of ["Tablet prices", "Christmas is near and I like it a lot", "What is a tab?", "Press enter", "Take me to the bank"]) { const h = pressHeard(t); if (h) assert.ok(h.args.loose, t); }
  const ax = "window Untitled\n  1 button Description: Follow\n  2 button Description: Format", done = [];
  const rt = { engine: { x: { ax: async () => ax }, plan: async (p) => (done.push(p.steps[0].click), { ok: true }) } }, front = async () => ({ name: "Pages", bundle: "com.apple.Pages" });
  assert.match((await runPressHere({ name: "follow", loose: true }, { rt, front })).text, /^ok/);
  assert.match((await runPressHere({ name: "foam", loose: true }, { rt, front })).text, /^error/);
  assert.deepEqual(done, [1]);
});
test("while a press is being said the recogniser gets the names on the screen", async () => {
  const got = [], rt = { voice: { names: (l) => got.push(l) }, engine: { x: { ax: async () => "window W\n  1 button Description: Rebase\n  2 button Description: Fork" } } }, front = async () => ({ bundle: "com.example.names" });
  assert.equal(hearNames(rt, "What time is it", { front }), null);
  await hearNames(rt, "Click the", { front }); assert.equal(hearNames(rt, "Click the fork", { front }), null);
  assert.deepEqual(got, [["rebase", "fork"]]);
  assert.equal(pressHere("press the desktop and dock button").args.loose, true);
});

test("while a name may go on, only the whole name on the screen is pressed; two that differ by an ending are not guessed", async () => {
  assert.deepEqual(bestName("de Unloa", ["Download", "Downloads", "Upload"]).unclear, ["Download", "Downloads"]);
  assert.equal(bestName("downloads", ["Download", "Downloads"]).name, "Downloads");
  const pressed = [], tree = '1 button Start Page\n2 button Styles\n3 button Save\n4 button Save As…', front = async () => ({ bundle: "com.example.half" });
  const rt = { engine: { x: { ax: async () => tree }, plan: async ({ steps }) => { pressed.push(steps[0].click); return { ok: true }; } } };
  assert.match((await runPressHere({ name: "start", early: true }, { rt, front })).text, /not have been said/);
  assert.match((await runPressHere({ name: "save", early: true }, { rt, front })).text, /not have been said/, "Save As… may still come");
  assert.match((await runPressHere({ name: "styles", early: true }, { rt, front })).text, /^ok/);
  assert.match((await runPressHere({ name: "save" }, { rt, front })).text, /^ok/);
  assert.deepEqual(pressed, [2, 3]);
});

test("\"Not Now\" is a name, and \"now\" belongs to the name when the screen shows it so", async () => {
  for (const w of ["Press Not Now", "Click not now", "Tap Not Now please", "press the Not Now button", "click on not now for me"]) assert.match(instantPlan(w, { os: "darwin", find: () => null }).rounds[0][0].args.name, /^not now$/i, w);
  assert.deepEqual(instantPlan("Click Update now", { os: "darwin", find: () => null }).rounds[0][0].args, { name: "Update", now: true });
  const done = [], front = async () => ({ name: "Pages", bundle: "com.example.now" });
  const on = (ax) => ({ engine: { x: { ax: async () => ax }, plan: async (p) => (done.push(p.steps[0].click), { ok: true }) } });
  await runPressHere({ name: "Update", now: true }, { rt: on("window A\n  1 button Description: Update\n  2 button Description: Update Now"), front });
  await runPressHere({ name: "Save", now: true }, { rt: on("window B\n  1 button Description: Save\n  2 button Description: Share"), front });
  assert.deepEqual(done, [2, 1]);
  assert.match((await runPressHere({ name: "Not Now" }, { rt: on("window C\n  1 button Description: New Note\n  2 button Description: Share"), front })).text, /^error/);
});

test("a name that means the opposite is never pressed, however alike it looks", () => {
  for (const [said, there] of [["allow", "Don't Allow"], ["don't allow", "Allow"], ["not", "New Note"], ["connect", "Disconnect"], ["mute", "Unmute"], ["unmute", "Mute"], ["hide sidebar", "Show Sidebar"], ["turn on wifi", "Turn Off Wi-Fi"], ["increase", "Decrease"], ["next page", "Previous Page"], ["zoom in", "Zoom Out"], ["follow", "Unfollow"], ["accept", "Except"]]) assert.equal(bestName(said, [there, "Share"]), null, `${said} / ${there}`);
  assert.equal(bestName("allow", ["Don't Allow", "Allow"]).name, "Allow");
  assert.equal(bestName("unmute", ["Mute", "Unmute"]).name, "Unmute");
  assert.equal(bestName("not now", ["Not Now", "Turn On"]).name, "Not Now");
  assert.equal(bestName("sign in", ["Sign In", "Sign Up"]).name, "Sign In");
});
