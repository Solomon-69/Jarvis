import test from "node:test";
import assert from "node:assert/strict";
import { bestOf, findOnMap, sameName, spiral } from "../src/maps/find-name.js";

const line = (text, x = 100, y = 100) => ({ text, x, y, width: 60, height: 12 });

test("a name on the map is known although a letter was misread or an accent is missing", () => {
  assert.equal(sameName("Czaslaw", "Czasław"), 1);
  assert.equal(sameName("Grondines", "Grondlnes"), 0.9);
  assert.equal(sameName("Sainte-Anne-de-la-Pérade", "Sainte-Anne-de-la-Perade"), 1);
  assert.equal(sameName("Kwongsai", "Kg. Kwongsai"), 0.8);
  assert.equal(sameName("Stoney Batter Creek", "Stony Batter Creek"), 0.9);
});
test("another name is not taken for it", () => {
  assert.equal(sameName("Portneuf", "Saint-Casimir"), 0);
  assert.equal(sameName("Rue de la", "Rue de la Gare"), 0);
  assert.equal(sameName("Ham", "Hamburg"), 0);
  assert.equal(sameName("Oslo", "Osla"), 0);
});
test("the surest of several is taken, with its middle", () => {
  const r = bestOf(["Portneuf"], [line("Portneuf-Station", 10, 10), line("Portneuf", 200, 300)]);
  assert.deepEqual([r.read, r.at], ["Portneuf", [230, 306]]);
});
test("the spiral covers each piece once, the nearest first", () => {
  const D = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] }, at = [0, 0], seen = new Set(["0,0"]), way = spiral();
  for (let i = 1; i < 25; i++) { const d = D[way.next().value]; at[0] += d[0]; at[1] += d[1]; seen.add(at.join()); }
  assert.equal(seen.size, 25);
  assert.ok([...seen].every((p) => p.split(",").every((n) => Math.abs(n) <= 2)));
});
test("it moves on until the name stands there, and says what it read when it is nowhere", async () => {
  const pieces = [[line("Donnacona")], [line("Cap-Santé")], [line("Portneuf")]], ways = [];
  let n = 0;
  const io = { read: async () => pieces[Math.min(n, 2)], move: async (w) => { n++; ways.push(w); }, left: () => 9999, where: () => [46.7, -71.9] };
  const r = await findOnMap(["Portneuf"], io);
  assert.deepEqual([r.hits[0].read, r.hits[0].place, r.pieces, ways], ["Portneuf", [46.7, -71.9], 3, ["right", "down"]]);
  n = 0;
  const none = await findOnMap(["Kluang"], { ...io, most: 4 });
  assert.deepEqual(none.hits, []);
  assert.deepEqual([none.pieces, none.names], [4, ["Donnacona", "Cap-Santé", "Portneuf"]]);
});
test("it ends before the time does", async () => {
  const r = await findOnMap(["Kluang"], { read: async () => [], move: async () => {}, left: () => 400 });
  assert.equal(r.pieces, 1);
});
test("a name within a longer one is kept while the search goes on", async () => {
  const pieces = [[line("Saint-Léonard-de-Portneuf")], [], [line("Portneuf")]];
  let n = 0;
  const r = await findOnMap(["Portneuf"], { read: async () => pieces[n], move: async () => { n++; }, left: () => 9999 });
  assert.deepEqual(r.hits.map((h) => [h.read, h.sure]), [["Portneuf", 1], ["Saint-Léonard-de-Portneuf", 0.8]]);
});
