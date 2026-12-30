// "Play GeoGuessr" is enough, in any wording; another map in the sentence goes straight to that map's address; a question about it starts nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { mapNamed, wantedMap } from "../src/agent/geoguessr/maps.js";

const STANDARD = ["Play GeoGuessr", "play geoguessr.", "Hey Jarvis, play GeoGuessr", "Open GeoGuessr and play", "Let's do a round of GeoGuessr", "Can you play a game of GeoGuessr for me?", "Start GeoGuessr please", "GeoGuessr", "I want you to play GeoGuessr now",
  "Play GeoGuessr and explain as you go", "Play GeoGuessr, get 5k every time", "Play GeoGuessr in Safari", "Play GeoGuessr as fast as you can", "Another game of GeoGuessr", "Play GeoGuessr and get a perfect score", "Play GeoGuessr on community world", "Play five rounds of GeoGuessr", "Play GeoGuessr at your best",
  "Play GeoGuessr on No Move", "Could you play GeoGuessr with me?"];
test("twenty ways of asking lead to the standard map", () => { for (const s of STANDARD) assert.equal(wantedMap(s)?.name, "a community world", s); });

test("another map in the sentence", () => {
  for (const [s, slug] of [["Play GeoGuessr on World", "world"], ["Play GeoGuessr France", "france"], ["Let's do a round on An Arbitrary World in GeoGuessr", "6089bfcff6a0770001f645dd"], ["play geoguessr on the famous places map", "famous-places"], ["Play GeoGuessr on the United States map", "usa"], ["Play GeoGuessr in Japan, no move", "japan"], ["Open GeoGuessr with A Rainbolt World", "65c86935d327035509fd616f"], ["Play GeoGuessr on Turkey", "turkey"]]) assert.equal(wantedMap(s)?.slug, slug, s);
  assert.equal(mapNamed("The Arbitrary World map")?.slug, "6089bfcff6a0770001f645dd");
});

test("a map nobody here knows, a question, an end, a game against others: nothing is opened", () => {
  for (const s of ["Open GeoGuessr", "Play guess who", "Play GeoGuessr on A Diverse World", "Play GeoGuessr on Croissant shops of Paris", "How good are you at GeoGuessr?", "What is GeoGuessr?", "Stop GeoGuessr", "Leave GeoGuessr", "Close GeoGuessr", "Play a GeoGuessr duel", "Play GeoGuessr against my friend", "Remind me to play GeoGuessr tomorrow", "Play some music", "Don't play GeoGuessr", "Search for GeoGuessr tips"]) assert.equal(wantedMap(s), null, s);
});

test("a misheard name of the game and words about how to play still open the standard map", () => {
  for (const w of ["play jio guesser", "Play G guesser.", "play geogesser.", "Play a game of giga guesser", "Play one game of GeoGuessr with everything you've got", "play Geo Guest", "Play GeoGuessr with explanations"]) assert.equal(wantedMap(w)?.name, "a community world", w);
  for (const w of ["Play GeoGuessr with the map Nowhere Known Land", "I am just guessing, play some music", "play GeoGuessr on Zyxland"]) assert.equal(wantedMap(w), null, w);
});
