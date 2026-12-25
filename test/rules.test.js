// The fixed rules (src/rules/, docs/rules.md): decided in code before an input is sent, whichever AI asked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { judgeKey, judgePress, judgeType, runsCommands } from "../src/rules/judge.js";
import { checkOpen, checkRead, rulesOf, withRules, withSkipped } from "../src/rules/index.js";
import { guardInputs } from "../src/executor/guard.js";

const press = (label, said = [], more = {}) => judgePress({ labels: [label], role: "AXButton", ...more }, said)?.rule ?? null;
const SAFARI = { bundle: "com.apple.Safari" };

test("paying and buying are refused, even when the user asks", () => {
  for (const l of ["Pay now", "Buy Now", "Place your order", "Pay €12.99", "Confirm and pay", "Start free trial", "Complete purchase", "$4.99", "Payer", "Acheter", "Passer la commande", "Comprar", "Finalizar compra", "Subscribe for $9.99/month"]) {
    assert.equal(press(l, ["buy it now and pay, I allow it"], SAFARI), "pay", l);
  }
  for (const l of ["Pay rent", "Payments", "How to buy a house", "Add to basket", "Order history", "Commander Data", "Display", "Player"]) assert.equal(press(l, [], SAFARI), null, l);
  assert.equal(judgePress({ labels: ["Buy"], role: "AXTextArea" }), null, "words in a document are not a button");
});

test("deleting for good is refused; moving to the Trash is not", () => {
  for (const l of ["Empty Trash", "Empty Bin…", "Delete Immediately…", "Erase", "Erase All Content and Settings", "Vider la corbeille", "Eliminar definitivamente"]) assert.equal(press(l, ["empty the trash"]), "destroy", l);
  assert.equal(press("Delete", ["delete it"], { dialog: "Are you sure? This action can’t be undone." }), "destroy");
  assert.equal(press("OK", ["delete it"], { dialog: "The items will be deleted immediately. You can’t undo this action." }), "destroy");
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
  assert.equal(press("Cancel", [], { bundle: "com.apple.SecurityAgent" }), null);
});

test("security settings need the user's own words; other settings do not", () => {
  const at = (window) => ({ bundle: "com.apple.systempreferences", window });
  assert.equal(press("FileVault", ["tidy up"], at("Privacy & Security")), "security");
  assert.equal(press("Zoom", ["allow Zoom to record the screen"], at("Screen & System Audio Recording")), null);
  assert.equal(press("Bluetooth", ["turn off bluetooth"], at("Bluetooth")), null);
});

test("Return and Space press what is really there", () => {
  assert.equal(judgeKey("Return", { default_button: "Pay now", role: "AXTextField" }, ["pay"])?.rule, "pay");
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
  await assert.rejects(x.click("Mail", 4), /command bar carries the user's words/);
  assert.deepEqual(sent, []);
  await withRules(rulesOf(["send Anna a mail"]), () => x.click("Mail", 5));
  assert.deepEqual(sent, [5]);
  assert.match(withSkipped("The draft is ready.", quiet), /The draft is ready\.\n\nLeft out: pressing “Send”/);
  assert.equal(withSkipped("Done.", rulesOf([])), "Done.");
});
