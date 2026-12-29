// The map opens by its address, Play is pressed on that page only, and the first step waits for the round; one request opens one game.
import test from "node:test";
import assert from "node:assert/strict";
import { beginGame, openGame } from "../src/agent/geoguessr/open.js";
import { runGeo } from "../src/agent/native-tools/geo.js";

const site = () => {
  const s = { url: "https://www.geoguessr.com/game/old", went: [], pressed: 0, round: false };
  s.x = { go: async () => true, page: async () => ({ url: s.url }), click: async (_, n) => { assert.equal(n, 7); s.pressed++; s.url = "https://www.geoguessr.com/game/new"; setTimeout(() => { s.round = true; }, 60); },
    ax: async () => (s.round ? "3 button (disabled) PLACE YOUR PIN ON THE MAP" : /maps/.test(s.url) ? "7 button PLAY" : "7 button PLAY AGAIN"), windowFrame: async () => ({ x: 0, y: 0, width: 1470, height: 800 }), capture: async () => ({ png: Buffer.from("p"), width: 1200 }), clickPoint: async () => {}, dragPoints: async () => {}, key: async () => {} };
  s.go = async ({ url }) => { s.went.push(url); setTimeout(() => { s.url = url; }, 60); return { text: "ok" }; };
  return s;
};

test("address, Play, round", async () => {
  const s = site(), rt = { engine: { x: s.x } }, it = openGame(rt, { name: "france", slug: "france" }, { go: s.go });
  assert.equal(openGame(rt, { name: "france", slug: "france" }, { go: s.go }), it, "asked for twice, opened once");
  const r = await runGeo("look", { rt });
  assert.match(r.text, /france is open/); assert.equal(r.images.length, 6); assert.deepEqual(s.went, ["https://www.geoguessr.com/maps/france"]); assert.equal(s.pressed, 1);
});
test("a map that is not known is said, and nothing is opened for a question", async () => {
  const s = site(), rt = { engine: { x: s.x } };
  assert.match((await runGeo({ play: "Croissants of Paris" }, { rt })).text, /address of the map .* is not known here/);
  assert.equal(beginGame(rt, "How good are you at GeoGuessr?"), null);
});
