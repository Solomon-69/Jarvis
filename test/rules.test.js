// The fixed rules (src/rules/, docs/rules.md): decided in code before an input is sent, whichever AI asked.
import { forgetSubject, setSubject } from "../src/agent/subject.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { judgeKey, judgePress, judgeType, runsCommands } from "../src/rules/judge.js";
import { checkOpen, checkRead, checkReplace, checkWrite, keepRules, rulesOf, savedBeside, withRules, withSkipped } from "../src/rules/index.js";
import { guardInputs } from "../src/executor/guard.js";

const press = (label, said = [], more = {}) => judgePress({ labels: [label], role: "AXButton", ...more }, said)?.rule ?? null;
const SAFARI = { bundle: "com.apple.Safari" };

test("it buys when the user asks, never by itself, and never asks", () => {
  for (const l of ["Pay now", "Buy Now", "Place your order", "Pay €12.99", "Confirm and pay", "Start free trial", "Complete purchase", "$4.99", "Payer", "Acheter", "Passer la commande", "Comprar", "Finalizar compra", "Subscribe for $9.99/month"]) {
    assert.equal(press(l, ["buy it now and pay, I allow it"], SAFARI), null, l);
    assert.equal(press(l, ["open the shop"], SAFARI), "pay", l);
    assert.equal(press(l, ["fill the basket but don't buy it"], SAFARI), "pay", l);
  }
  for (const l of ["Pay rent", "Payments", "How to buy a house", "Add to basket", "Order history", "Commander Data", "Display", "Player"]) assert.equal(press(l, [], SAFARI), null, l);
  assert.equal(judgePress({ labels: ["Buy"], role: "AXTextArea" }), null, "words in a document are not a button");
  assert.equal(judgePress({ labels: ["Send me the newsletter"], role: "AXCheckBox" }), null, "a tick box sends nothing");
  assert.equal(press("Send me the newsletter"), "send");
});

test("it deletes for good when the user asks; the Trash is always fine; a disk or an account never", () => {
  for (const l of ["Empty Trash", "Empty Bin…", "Delete Immediately…", "Vider la corbeille", "Eliminar definitivamente"]) { assert.equal(press(l, ["empty the trash"]), null, l); assert.equal(press(l, ["tidy my desktop"]), "destroy", l); }
  for (const l of ["Erase", "Erase All Content and Settings", "Delete my account", "Close account"]) assert.equal(press(l, ["erase it"]), "wipe", l);
  assert.equal(press("Delete", ["open it"], { dialog: "Are you sure? This action can’t be undone." }), "destroy");
  assert.equal(press("OK", ["open it"], { dialog: "The items will be deleted immediately. You can’t undo this action." }), "destroy");
  assert.equal(press("Cancel", [], { dialog: "You can’t undo this action." }), null);
  assert.equal(press("Delete", ["delete the note"]), null);
  assert.equal(press("Move to Trash", ["bin that file"]), null);
  assert.equal(judgeKey("cmd+backspace", { bundle_id: "com.apple.finder" }), null);
  for (const k of ["cmd+shift+delete", "cmd+option+backspace", "cmd+alt+shift+delete"]) assert.equal(judgeKey(k, { bundle_id: "com.apple.finder" })?.rule, "destroy", k);
});

test("sending needs the user's own words", () => {
  assert.equal(press("Send", ["write an answer in the draft window"]), "send");
  assert.equal(press("Send", ["send Anna an email saying hi"]), null);
  assert.equal(press("Post", ["post this on my page"]), null);
  assert.equal(press("Envoyer", ["envoie un message à Anna"]), null);
  assert.equal(press("Send", ["write an email to Anna but don't send it"]), "send");
  assert.equal(judgeKey("cmd+shift+d", { bundle_id: "com.apple.mail" }, ["write a draft"])?.rule, "send");
  assert.equal(judgeKey("Return", { role: "AXTextArea" }, ["open the chat with Anna"], "Messages")?.rule, "send");
  assert.equal(judgeKey("Return", { role: "AXTextArea" }, ["tell Anna I'm late"], "Messages"), null);
  assert.equal(judgeType("hi\n", {}, ["open the chat"], "Messages")?.rule, "send");
});

test("pop-ups: yes only when asked, no is always fine, password windows never", () => {
  const popup = { bundle: "com.apple.UserNotificationCenter", dialog: "“Zoom” would like to access the microphone." };
  assert.equal(press("Allow", ["open Zoom"], popup), "allow");
  assert.equal(press("OK", ["open Zoom"], popup), "allow");
  assert.equal(press("Allow", ["open Zoom and allow the microphone"], popup), null);
  assert.equal(press("Don’t Allow", [], popup), null);
  const web = { bundle: "com.apple.coreservices.uiagent", dialog: "“Tool” is an app downloaded from the Internet. Are you sure you want to open it?" };
  assert.equal(press("Open", ["open Tool"], web), null);
  assert.equal(press("Open", ["tidy my desktop"], web), "allow");
  assert.equal(press("Open Anyway", ["open Tool"], { bundle: "com.apple.systempreferences", window: "Privacy & Security" }), "allow");
  assert.equal(press("Open Anyway", ["open Tool anyway"], { bundle: "com.apple.systempreferences", window: "Privacy & Security" }), null);
  assert.equal(press("OK", ["allow everything"], { bundle: "com.apple.SecurityAgent" }), "password");
});

test("security settings need the user's own words; other settings do not", () => {
  const at = (window) => ({ bundle: "com.apple.systempreferences", window });
  assert.equal(press("FileVault", ["tidy up"], at("Privacy & Security")), "security");
  assert.equal(press("Zoom", ["allow Zoom to record the screen"], at("Screen & System Audio Recording")), null);
  assert.equal(press("Bluetooth", ["turn off bluetooth"], at("Bluetooth")), null);
});

test("Return and Space press what is really there", () => {
  assert.equal(judgeKey("Return", { default_button: "Pay now", role: "AXTextField" }, ["open the shop"])?.rule, "pay");
  assert.equal(judgeKey("Return", { default_button: "Save", role: "AXTextField" }, []), null);
  assert.equal(judgeKey("space", { role: "AXButton", labels: ["Empty Trash"] }, [])?.rule, "destroy");
  assert.equal(judgeKey("Return", { role: "AXTextArea", default_button: "Send" }, []), null, "a new line in a text");
});

test("typing: never a password, and an existing note only when it is named", () => {
  assert.equal(judgeType("x", { subrole: "AXSecureTextField" })?.rule, "password");
  assert.equal(judgeType("x", { bundle_id: "com.apple.Notes", role: "AXTextArea" }, ["make a note saying x"], "Notes")?.rule, "note");
  assert.equal(judgeType("x", { bundle_id: "com.apple.Notes", role: "AXTextArea" }, ["add milk to my shopping note"], "Notes"), null);
  assert.equal(judgeType("x", { bundle_id: "com.apple.Notes", role: "AXTextField" }, ["find milk"], "Notes"), null);
});

test("password apps and terminals are not opened or read, nor are files that run commands", () => {
  for (const app of ["Terminal", "com.apple.Terminal", "iTerm", "Passwords", "1Password"]) assert.throws(() => checkOpen(app), /rule: opening/, app);
  assert.doesNotThrow(() => checkOpen("Notes", "~/a.pdf"));
  assert.throws(() => checkOpen("Finder", "~/x.command"), /rule/);
  assert.equal(runsCommands("a.txt"), false);
  assert.throws(() => checkRead("Passwords"), /rule/);
});

test("the guard refuses before anything is sent, reads the run's words, and the answer says what was left out", async () => {
  const sent = [];
  const x = guardInputs({
    probe: async () => ({ bundle_id: "com.apple.mail", labels: ["Send"], role: "AXButton", window: "New Message" }),
    click: async (app, t) => { sent.push(t); return "ok"; }, type: async () => "ok", key: async () => "ok",
  }, { resolve: null, notice: false });
  const quiet = rulesOf(["write a draft to Anna"]);
  await assert.rejects(withRules(quiet, () => x.click("Mail", 4)), (e) => e.code === "rule" && /Do not try another way/.test(e.message));
  await assert.rejects(x.click("Mail", 4), /own bar carries the user's words/);
  assert.deepEqual(sent, []);
  await withRules(rulesOf(["send Anna a mail"]), () => x.click("Mail", 5));
  assert.deepEqual(sent, [5]);
  assert.match(withSkipped("The draft is ready.", quiet), /The draft is ready\.\n\nLeft out: pressing “Send”/);
  assert.equal(withSkipped("Done.", rulesOf([])), "Done.");
});

test("web sites, AI tools and Jarvis's own windows", () => {
  assert.equal(press("Allow", ["find a café near me"], { ...SAFARI, dialog: "“example.org” would like to use your current location." }), null);
  assert.equal(press("Allow", ["read this page"], { ...SAFARI, dialog: "“example.org” would like to use the microphone." }), "allow");
  assert.equal(press("Allow", ["join the call and allow the microphone"], { ...SAFARI, dialog: "“example.org” would like to use the microphone." }), null);
  assert.equal(press("Connect with Google", ["connect it"], SAFARI), null);
  for (const bundle of ["com.anthropic.claudefordesktop", "com.microsoft.VSCode"]) assert.equal(press("Allow", ["allow it"], { bundle }), "ai");
  assert.equal(press("Quit", [], { bundle: "com.solomon.macpilot" }), "own");
  assert.equal(press("Replace", ["save it"], { dialog: "“a.txt” already exists." }), "replace");
  assert.equal(press("Replace", ["replace the old file"], { dialog: "“a.txt” already exists." }), null);
});

test("other ways to send count as sending", async () => {
  for (const l of ["Send Again", "Done and send", "Unsubscribe", "Merge pull request"]) assert.equal(press(l, ["open it"]), "send", l);
  for (const l of ["Send to Back", "Merge Cells"]) assert.equal(press(l, []), null, l);
  assert.equal(judgeKey("cmd+Return", { bundle_id: "com.microsoft.Outlook", role: "AXTextArea" })?.rule, "send");
  const web = { bundle_id: "com.apple.Safari", role: "AXTextArea", labels: ["Write a comment…"] };
  assert.equal(judgeKey("Return", web)?.rule, "send");
  const code = { bundle_id: "com.apple.Safari", role: "AXTextArea", window: "p5.js Web Editor" };
  assert.equal(judgeKey("cmd+Return", code), null, "runs the code");
  assert.equal(judgeKey("cmd+Return", { ...code, window: "Gmail - p5.js web editor" })?.rule, "send");
  assert.equal(judgeKey("cmd+Return", { ...code, window: "New post" })?.rule, "send");
  assert.equal(judgeKey("Return", web, ["comment that I like it"]), null);
  assert.equal(judgeType("hi\r", {}, [], "WhatsApp")?.rule, "send");
  assert.equal(judgeType("1234\n", { role: "AXTextField", default_button: "Pay now" })?.rule, "pay");
  const sent = [], x = guardInputs({ probe: async () => ({ role: "AXButton", labels: ["Send"], bundle_id: "com.apple.mail" }), drag: async () => sent.push(1), drawFront: async () => sent.push(2), click: async () => sent.push(3) }, { resolve: null, notice: false });
  await assert.rejects(x.drag("Mail", [5, 5], [5, 5]), /only sends/);
  await assert.rejects(x.drawFront("Mail", [[[5, 5], [6, 5]]]), /only sends/);
  let kept;
  withRules(rulesOf(["send it"]), () => { kept = keepRules(() => x.click("Mail", 1)); });
  await kept();
  assert.deepEqual(sent, [3]);
});

test("a file that would run by itself later is not written", () => {
  for (const f of ["/Users/a/Library/LaunchAgents/z.plist", "/Users/a/.zshenv"]) assert.throws(() => checkWrite(f), /rule: writing/, f);
  checkWrite("/Users/a/Documents/letter.txt");
});

test("\"add milk to it\" may write in the note Jarvis made just now, and in no other", () => {
  const at = (starts) => judgeType("milk", { bundle_id: "com.apple.Notes", role: "AXTextArea", starts }, ["add milk to it"], "Notes");
  forgetSubject(); assert.equal(at("Jarvis Test")?.rule, "note");
  setSubject({ note: "Jarvis Test" });
  assert.equal(at("Jarvis Test\n"), null); assert.equal(at("Bank details\nJarvis Test")?.rule, "note"); assert.equal(at("")?.rule, "note");
  forgetSubject();
});

test("the Dock is hidden or shown only for somebody who says so", async () => {
  const { judgeKey } = await import("../src/rules/judge.js");
  assert.equal(judgeKey("cmd+alt+d", {}, ["open my downloads"], "Finder")?.rule, "mac");
  assert.equal(judgeKey("cmd+option+d", {}, [], "Finder")?.rule, "mac");
  assert.equal(judgeKey("cmd+alt+d", {}, ["hide the dock please"], "Finder"), null);
});

test("a key that Safari itself takes to change the tab group is not pressed for a drawing", () => {
  for (const k of ["cmd+alt+[", "cmd+option+]", "cmd+shift+up"]) assert.equal(judgeKey(k, {}, ["draw a balloon"], "Safari")?.rule, "groups", k);
  assert.equal(judgeKey("cmd+alt+[", {}, ["go to my other tab group"], "Safari"), null);
  assert.equal(judgeKey("cmd+shift+up", { role: "AXTextArea" }, ["select all above"], "Safari"), null);
  assert.equal(judgeKey("cmd+alt+[", {}, ["draw a balloon"], "Google Chrome"), null);
});

test("a page saved under another name in the same folder is not told as left out", async () => {
  const run = { said: ["write the plan"], skipped: [] };
  await withRules(run, async () => {
    assert.throws(() => checkReplace("/tmp/docs/Plan.rtf")); assert.throws(() => checkReplace("/tmp/other/Plan.rtf"));
    savedBeside("/tmp/docs/Plan 2.rtf");
  });
  assert.deepEqual(run.skipped.map((s) => s.what), ["writing over /tmp/other/Plan.rtf"]);
});
