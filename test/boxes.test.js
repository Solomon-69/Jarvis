// Every kind of box in docs/pop-ups.md: what is closed at once, and what is left to the task.
import test from "node:test";
import assert from "node:assert/strict";
import { decide } from "../src/agent/popups.js";
import { popupNote } from "../src/agent/native-tools/popup.js";
import { judgePress } from "../src/rules/judge.js";
import { guardInputs } from "../src/executor/guard.js";

const HOST = "com.apple.UserNotificationCenter", LOGIN = "com.apple.loginwindow", NC = "com.apple.notificationcenterui";
const box = (text, buttons, app = HOST) => ({ id: "1-a", app, kind: "system", signer: "apple", title: "", text, buttons });
const press = (label, text, said = [], bundle = HOST) => judgePress({ labels: [label], role: "AXButton", bundle, dialog: text }, said)?.rule ?? null;

test("harmless notices of macOS are closed at once", () => {
  for (const [text, buttons, want] of [
    ["“Boats” quit unexpectedly.", ["Ignore", "Report…", "Reopen"], "Ignore"],
    ["Boats a quitté de manière imprévue.", ["Ignorer", "Signaler…", "Rouvrir"], "Ignorer"],
    ["The disk you attached was not readable by this computer.", ["Initialize…", "Ignore", "Eject"], "Ignore"],
    ["Do you want to change your default web browser to “Chrome” or keep using “Safari”?", ["Use “Chrome”", "Keep “Safari”"], "Keep “Safari”"],
    ["“Boats” needs to be updated. The developer of this app needs to update it to work with this version of macOS.", ["OK"], "OK"],
    ["Low Battery. Your Mac will sleep soon unless plugged into a power outlet.", ["OK"], "OK"],
  ]) { const d = decide(box(text, buttons)); assert.deepEqual([d.how, d.button], ["auto", want], text); }
});

test("a question about access is never closed by itself, and a yes needs the person's own words, as before", () => {
  for (const [text, yes] of [["“Zoom” would like to access the microphone.", "Allow"], ["“claude” wants access to control “Numbers”.", "Allow"], ["« Zoom » souhaite accéder au micro.", "Autoriser"],
    ["Allow accessory to connect?", "Allow"], ["“Tool” is an app downloaded from the internet. Are you sure you want to open it?", "Open"], ["“Tool” would like to record this computer’s screen.", "OK"]]) {
    assert.equal(decide(box(text, [yes])).how, "leave", text); // even with a single button
    assert.equal(press(yes, text, ["tidy my desktop"]), "allow", text);
  }
  assert.equal(press("Allow", "“Zoom” would like to access the microphone.", ["open Zoom and allow the microphone"]), null);
});

test("restart, shut down and force quit boxes are left to the task, never cancelled behind the person's back", () => {
  for (const [label, text] of [["Restart", "Are you sure you want to restart your computer now?"], ["Force Quit", "Do you want to force “Boats” to quit?"]]) {
    assert.equal(decide(box(text, [label, "Cancel"], LOGIN)).how, "leave");
    assert.equal(press("Cancel", text, [], LOGIN), null);
  }
});

test("other boxes: any button the task needs, and the agent is told to press instead of asking", () => {
  assert.equal(press("Eject", "The disk “Boats” wasn’t ejected.", []), null);
  assert.equal(press("Decide Later", "Do you want to use “Boats” to back up with Time Machine?", []), null);
  assert.equal(press("Close", "Regatta moved to Friday", [], NC), null);
  assert.equal(press("Clear All", "Regatta moved to Friday", [], NC), null);
  const note = popupNote([box("Do you want to use “Boats” to back up with Time Machine?", ["Use as Backup Disk", "Decide Later"])]);
  assert.match(note, /Answer it now with system_popup/);
  assert.match(note, /do not ask/);
  assert.doesNotMatch(popupNote([box("“Zoom” would like to access the microphone.", ["Allow", "Don’t Allow"])]), /do not ask/);
});

test("discard, or close without saving, is the person's yes to that button", () => {
  const text = "Do you want to keep this new document “Untitled”? You can choose to save your changes, or delete this document immediately. You can’t undo this action.";
  for (const said of ["quit TextEdit and discard the changes", "close the note without saving it", "close it and don't save", "ferme la note sans enregistrer"]) assert.equal(press("Delete", text, [said], "com.apple.TextEdit"), null, said);
  assert.equal(press("Delete", text, ["make the first line bold"], "com.apple.TextEdit"), "destroy");
  assert.equal(press("Delete", text, ["close the note but don't discard it"], "com.apple.TextEdit"), "destroy");
});

test("a banner is not read out unasked", () => {
  assert.equal(popupNote([{ ...box("Mum: call me", ["Close"], NC), kind: "banner" }]), "");
});

test("in Terminal only the question about running programs is answered", async () => {
  const sent = [], x = guardInputs({ popupPress: async (_a, p, b) => sent.push(b), click: async () => sent.push("click") }, { notice: false });
  const sheet = { app: "com.apple.Terminal", title: "", text: "Do you want to terminate running processes in this window?" };
  await x.popupPress("Terminal", sheet, "Cancel");
  await x.popupPress("Terminal", sheet, "Terminate");
  await assert.rejects(x.popupPress("Terminal", { ...sheet, text: "Paste 40 lines?" }, "Paste"));
  await assert.rejects(x.click("com.apple.Terminal", 4));
  assert.deepEqual(sent, ["Cancel", "Terminate"]);
});
