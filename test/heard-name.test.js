// "GeoGuessr" as ten voices were heard (src/agent/geoguessr/heard-name.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { withGameName } from "../src/agent/geoguessr/heard-name.js";
import { wantedMap } from "../src/agent/geoguessr/maps.js";

test("however the name was heard, the game starts with its own tool", () => {
  for (const w of ["Plagiaser.", "Plague Geogesser.", "Play J Guesser.", "Plaggy Gesser.", "Play geogess.", "Play Gesser.", "Play Gessa.", "Can you play a game of Jigasa?", "Play Geaguesser and explain as you go.", "Play G guesser.", "play geogesser.", "Hey Jarvis, play giga guesser", "Play a round of guesser"]) assert.equal(wantedMap(w)?.name, "a community world", w);
});
test("other words stay as they are and start nothing", () => {
  for (const w of ["Play guess who", "Guess the song", "Play the gasser", "Play a guessing game", "Play jazz", "Who is the best guesser?", "Play Jigsaw", "Play Gaga", "Write that a good guesser wins", "Play Grease", "Is the gas on?", "What is a plague?", "Play Plague Inc", "play Joe guest", "Play G-Eazy", "Get gas", "Play Degas documentary", "the jaguar passes"]) { assert.equal(withGameName(w), w); assert.equal(wantedMap(w), null, w); }
});
