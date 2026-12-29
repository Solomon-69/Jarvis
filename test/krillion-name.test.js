// "Krillion" is understood however the microphone writes it, and ordinary sentences keep their words.
import test from "node:test";
import assert from "node:assert/strict";
import { heardNames, plainSpeech } from "../src/agent/plain-speech.js";
const heard = (t) => heardNames(plainSpeech(t));

test("the game's name as it is heard", () => {
  for (const t of ["Play Krillian and get it", "open crillion", "open krill ian", "play carillion", "open Carillon", "start gorillion", "open trillion", "play quillion please", "open today's Krillion", "open grillion in Safari", "Hey Jarvis, can you play crillian for me?"])
    assert.match(heard(t), /Krillion/, t);
  for (const t of ["play one in a krillion", "play one in a million", "what's the one in a million answer for this", "what is the one in a crillion answer today", "tell me the one in a trillion answer"])
    assert.match(heard(t), /one in a Krillion/i, t);
});

test("ordinary words stay", () => {
  for (const t of ["how many zeros has a trillion", "what is one in a million as a percentage", "she is one in a million", "what does krill eat", "open the Carillon Hotel page", "play the carillon concert on YouTube", "is a billion more than a million", "open Quilt", "look up gorilla", "open the settings"])
    assert.doesNotMatch(heard(t), /Krillion/, t);
  assert.equal(heard('write "one in a million answer" in Notes'), 'write "one in a million answer" in Notes');
});
