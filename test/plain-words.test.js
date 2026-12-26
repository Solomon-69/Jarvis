import test from "node:test";
import assert from "node:assert/strict";
import { instantPlan } from "../src/agent/instant.js";
import { heardNames, plainSpeech } from "../src/agent/plain-speech.js";

const calls = (s) => instantPlan(s, { os: "darwin", find: (n) => (/^(notes|spotify|safari)$/i.test(n) ? n : null) })?.rounds.flat().map((c) => `${c.name} ${Object.values(c.args).join(" ")}`);

test("spoken settings run without a model, whatever is wrapped around them", () => {
  assert.deepEqual(calls("right we're watching a film so make the screen dark and turn the sound up to like eighty, no seventy, seventy's fine"), ["mac control dark mode on", "mac_settings 70"]);
  assert.deepEqual(calls("um can you make it dark"), ["mac control dark mode on"]);
  assert.deepEqual(calls("turn the volume down a bit please"), ["mac_settings down"]);
  assert.deepEqual(calls("set the volume to twenty five"), ["mac_settings 25"]);
});

test("words to write, and anything left over, go to the brain", () => {
  assert.deepEqual(calls("make a note saying um turn the volume down"), ["new_note um turn the volume down"]);
  for (const s of ["make it dark like the photo I sent Ana", "turn the sound up to seventy and tell Leo I'm ready", "make the title dark blue"]) assert.equal(calls(s), undefined, s);
});

test("what was really heard on 26 Dec 2026: the site, Claude and the name called once more", () => {
  for (const [heard, meant] of [["open Geogasser back up", "open GeoGuessr back up"], ["Open to your guesser and play game", "Open GeoGuessr and play game"], ["hide everything except claws.", "hide everything except Claude."], ["make GeoGas a full screen", "make GeoGuessr a full screen"], ["the cat has sharp claws", "the cat has sharp claws"], ["guess the word", "guess the word"], ["open your guest list", "open your guest list"]]) assert.equal(heardNames(heard), meant);
  assert.equal(plainSpeech("open a new tab. Hey Jabas"), "open a new tab");
  assert.equal(plainSpeech("write a note saying good morning. Hey Java is a language"), "write a note saying good morning. Hey Java is a language");
});
test("the own name is put right in a title too, but Java stays Java", () => {
  assert.equal(heardNames("Now export it as a PDF to my desktop, and call it Java's test bicycle."), "Now export it as a PDF to my desktop, and call it Jarvis test bicycle.");
  assert.equal(heardNames("find Java's class loader"), "find Java's class loader"); assert.equal(heardNames("look up Java's coffee farms"), "look up Java's coffee farms");
});
