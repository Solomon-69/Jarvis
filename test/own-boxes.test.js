// The questions of macOS that Jarvis brought up itself: which are answered with yes, and that each is pressed once.
import test from "node:test";
import assert from "node:assert/strict";
import { ownYes } from "../src/rules/boxes.js";
import { isBusy, isWorkingIn, worksIn } from "../src/rules/working.js";
import { answerOwn } from "../src/agent/own-boxes.js";

const OWN = "com.solomon.macpilot", NOTES = "com.apple.VoiceMemos";
const box = (text, buttons = ["Don’t Allow", "Allow"], more = {}) => ({ id: "1-a", app: "com.apple.UserNotificationCenter", kind: "system", signer: "apple", asker: OWN, title: "", text, buttons, ...more });
const BYPASS = box("“Jarvis” is requesting to bypass the system private window picker and directly access your screen and audio.", ["Allow", "Open System Settings"]);

test("a question about Jarvis itself gets its yes, in three languages", () => {
  assert.equal(ownYes(BYPASS).button, "Allow");
  assert.equal(ownYes(box("“Jarvis” wants access to control “Notes”.")).button, "Allow");
  assert.equal(ownYes(box("“Jarvis” would like to access files in your Documents folder.")).button, "Allow");
  assert.equal(ownYes(box("“Jarvis” souhaite accéder au micro.", ["Ne pas autoriser", "Autoriser"])).button, "Autoriser");
  assert.equal(ownYes(box("“Jarvis” quiere acceder al micrófono.", ["No permitir", "Permitir"])).button, "Permitir");
});

test("the calendar, asked as Allow “Jarvis” to …, gets its yes; the same for another app or for passkeys not", () => {
  const ask = "Allow “Jarvis” to add events to your calendar?";
  assert.equal(ownYes(box(ask)).button, "Allow");
  assert.equal(ownYes(box("Allow “Jarvis” full access to your calendar?", ["Don’t Allow", "Allow Full Access"])).button, "Allow Full Access");
  assert.equal(ownYes(box("Autoriser «\u00a0Jarvis\u00a0» à ajouter des évènements à votre calendrier ?", ["Ne pas autoriser", "Autoriser"])).button, "Autoriser");
  assert.equal(ownYes(box("¿Permitir que Jarvis añada eventos a tu calendario?", ["No permitir", "Permitir"])).button, "Permitir");
  assert.equal(ownYes(box(ask, undefined, { asker: "" })), null, "another program of that name is running");
  assert.equal(ownYes(box("Allow “Notes” to access your calendar?", undefined, { asker: "com.apple.Notes" }), () => true), null);
  assert.equal(ownYes(box("Allow “Jarvis” to access your accounts with saved passkeys?")), null);
});

test("a password, money, deleting, another maker or another asker gets none", () => {
  assert.equal(ownYes({ ...BYPASS, signer: "ABC" }), null);
  assert.equal(ownYes({ ...BYPASS, kind: "floating" }), null);
  assert.equal(ownYes({ ...BYPASS, asker: "" }), null, "another program of that name is running");
  assert.equal(ownYes({ ...BYPASS, asker: "com.other.recorder" }, () => true), null, "the screen for another app");
  for (const t of ["“Jarvis” wants to make changes.", "“Jarvis” would like to delete “x”.", "“Jarvis” wants to send a message."]) assert.equal(ownYes(box(t)), null, t);
  assert.equal(ownYes(box("“Jarvis” would like to access the microphone.", ["Open System Settings", "Deny"])), null);
});

test("an app Jarvis works in may have what it asks for, a browser or an idle app not", () => {
  const place = box("“Voice Memos” would like to use your current location.", ["Don’t Allow", "Allow"], { asker: NOTES });
  assert.equal(ownYes(place, isWorkingIn), null);
  worksIn(NOTES);
  assert.equal(ownYes(place, isWorkingIn).button, "Allow");
  const why = " Voice Memos will be named with the location where they are recorded.";
  assert.equal(ownYes({ ...place, text: place.text + why }, isWorkingIn).button, "Allow", "the reason under it is not the question");
  assert.equal(ownYes({ ...place, text: "“Voice Memos” would like to record this computer’s screen and audio. It helps." }, isWorkingIn), null);
  assert.equal(ownYes({ ...place, text: "“Voice Memos” wants access to control “Finder”. It helps." }, isWorkingIn), null);
  assert.equal(isWorkingIn(NOTES, Date.now() + 61_000), false);
  assert.equal(isBusy(Date.now() + 61_000), false);
  assert.equal(ownYes({ ...place, asker: "com.apple.Safari" }, () => true), null);
});

test("a task that knows its app by name counts too", () => {
  const place = box("“Photo Booth” would like to access the camera.", ["Don’t Allow", "Allow"], { asker: "com.apple.PhotoBooth" });
  assert.equal(ownYes(place, isWorkingIn), null);
  worksIn("Photo Booth");
  assert.equal(ownYes(place, isWorkingIn).button, "Allow");
  assert.equal(ownYes({ ...place, asker: "" }, isWorkingIn), null, "two apps of that name are running");
});

test("pressed once, and a box that stays is left alone for a while", async () => {
  let open = [BYPASS]; const presses = [], tried = new Map(), log = () => {};
  const x = { popups: async (app, o) => { assert.deepEqual([app, o], [undefined, { system: true }]); return open; }, popupPress: async (app, p, b) => { presses.push(b); open = []; return { result: "closed" }; } };
  assert.equal((await answerOwn(x, tried, { log })).length, 1);
  assert.equal((await answerOwn(x, tried, { log })).length, 0);
  assert.deepEqual(presses, ["Allow"]);
  let n = 0; const stuck = { popups: async () => [BYPASS], popupPress: async () => { n++; return { result: "open" }; } };
  for (let i = 0; i < 6; i++) await answerOwn(stuck, tried, { log, now: () => 1000 });
  assert.equal(n, 3);
  await answerOwn(stuck, tried, { log, now: () => 62_000 });
  assert.equal(n, 4);
});
