// "Close all apps" in the words people use (src/agent/many-apps.js), and the wrapping of speech taken off (plain-speech.js).
import test from "node:test";
import assert from "node:assert/strict";
import { closesItself, manyApps } from "../src/agent/many-apps.js";
import { heardNames, plainSpeech } from "../src/agent/plain-speech.js";

const APPS = ["Safari", "Notes", "Google Chrome", "TextEdit", "Finder", "Calendar", "Claude"], find = (n) => APPS.find((a) => a.toLowerCase() === String(n).trim().toLowerCase()) ?? null;
const is = (text, want) => assert.deepEqual(manyApps(text, find), want && { keep: [], front: false, self: false, ...want }, text);

test("closing and hiding all apps, in many words", () => {
  for (const t of ["Close all apps.", "close all the apps", "can you close everything", "quit all my apps please", "I need you to get rid of all of these windows please", "um could you close down all of the open apps", "Close every app that is open", "shut everything down", "close all apps right now", "Hey Jarvis, close all the windows"]) is(t, { do: "close" });
  is("I wanted you to close all the apps that Cloud Code isn't using right now.", { do: "close", keep: ["Claude"] });
  is("can you close all the other apps that Claude doesn't need", { do: "close", keep: ["Claude"] });
  is("close everything except Safari and Notes", { do: "close", keep: ["Safari", "Notes"] });
  is("close all other apps", { do: "close", front: true });
  is("close everything else", { do: "close", front: true });
  is("can you minimize all the windows beside Claude?", { do: "hide", keep: ["Claude"] });
  is("I want you to minimize all apps besides uh clouding Chrome", { do: "hide", keep: ["Claude", "Google Chrome"] });
  is("minimize all the other tabs", { do: "hide", front: true });
  is("hide everything I'm not using", { do: "hide", front: true });
  is("close all apps and yourself", { do: "close", self: true });
});

test("what is about something else is left to others", () => {
  for (const t of ["close all tabs", "close Safari", "close the window", "close all the apps and open Notes", "hide Safari", "close everything except the blue one", "delete all my files", "end the call"]) assert.equal(manyApps(t, find), null, t);
});

test("Jarvis closes itself only when told to", () => {
  for (const t of ["close yourself", "quit Jarvis", "Can you close yourself please", "shut yourself down", "turn yourself off"]) assert.equal(closesItself(t), true, t);
  for (const t of ["close Safari", "Jarvis, close Safari", "close all apps", "quit"]) assert.equal(closesItself(t), false, t);
});

test("the wrapping of speech goes, the request stays", () => {
  const w = { "what I want you to do is I want you to open Safari": "open Safari", "What I want you to do is, I want you to open Safari and go on YouTube": "open Safari and go on YouTube", "Hey Java, it's open Safari and I want you to go to Wikipedia": "open Safari and go to Wikipedia",
    "He drives a s um open Geo guesser in Safari and play a game": "open Geo guesser in Safari and play a game", "Okay, so mm, I want you to open the app.": "open the app.", "could you please open Notes": "open Notes", "I'd like you to turn the volume down": "turn the volume down", "open Safari": "open Safari", "play a hard day's night": "play a hard day's night" };
  for (const [a, b] of Object.entries(w)) assert.equal(plainSpeech(a), b, a);
  assert.equal(plainSpeech("make a note saying um, I want you to call me"), "make a note saying um, I want you to call me");
  assert.equal(plainSpeech("tell Tom that I want you to come"), "tell Tom that I want you to come");
  assert.equal(heardNames("open Geogesser and Cloud Code"), "open GeoGuessr and Claude");
  assert.equal(heardNames("save it to cloud storage"), "save it to cloud storage");
});

test("its own name is put right in a title too, however it was heard", () => {
  assert.equal(heardNames("Export it as a PDF to my desktop, please, and call it Jivus Test volcano."), "Export it as a PDF to my desktop, please, and call it Jarvis Test volcano.");
  assert.equal(heardNames("Make a script in JavaScript"), "Make a script in JavaScript");
});
