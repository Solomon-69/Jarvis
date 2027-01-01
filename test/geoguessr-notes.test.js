// The notes of a round and what is answered from them; the profile for 5,000 points; the true place read after a guess.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.OPENSKYDIVE_LOG_DIR = mkdtempSync(join(tmpdir(), "geo-notes-"));
const { styleIn } = await import("../src/agent/geoguessr/styles.js");
const { answerWhy, asksWhy, asksWhyLater, beginNotes, endNotes, lookBack, NO_NOTES, noteText, roundAsked, savedRounds, think } = await import("../src/agent/geoguessr/notes.js");
const { isExact, setExact, wantsExact } = await import("../src/agent/geoguessr/exact.js");
const { acrossFrom, shownAfter } = await import("../src/maps/pin.js");
const { runGeo } = await import("../src/agent/native-tools/geo.js");

test("a round is written down while it is played, and the answer comes from those notes", async () => {
  const x = {}, t = Date.now();
  beginNotes(x, { map: "world", pictures: [{ data: Buffer.from("p") }] }, t);
  think(x, { because: "Catalan sign and olive trees: the coast near Tarragona", best: [41.1, 1.2], within: 60 }, t + 9000);
  const note = endNotes(x, { pin: [41.1, 1.2], points: "4,850", distance: "190 km", truth: [39.6, 2.9] }, t + 30_000);
  assert.equal(note.points, 4850); assert.equal(savedRounds().length, 1); assert.ok(readdirSync(join(process.env.OPENSKYDIVE_LOG_DIR, "geoguessr-rounds")).some((f) => f.endsWith("seen1.jpg")));
  assert.match(noteText(note), /after 9 s: Catalan sign.*best guess then 41\.100, 1\.200, sure within 60 km/); assert.match(noteText(note), /4850 points, 190 km away; the true place was near 39\.801, 2\.672/);
  let asked; const talker = { ask: async (words, notes) => { asked = notes; return "I took the Catalan sign for Tarragona; it was Mallorca."; } };
  assert.match(await answerWhy(talker, "Why didn't you get 5,000?"), /Mallorca/); assert.match(asked, /olive trees/);
  await lookBack(talker, note, []); assert.match(savedRounds()[0].lesson, /Mallorca/);
  assert.equal(beginNotes(x, {}, t + 40_000).round, 2);
});

test("without notes it says so, and nobody is asked to make something up", async () => {
  assert.equal(await answerWhy({ ask: async () => { throw new Error("not to be asked"); } }, "why did you guess there", { rounds: [] }), NO_NOTES);
});

test("what was seen further along the road is kept beside the first three pictures, the map is not", () => {
  const picture = (n) => ({ data: Buffer.from(`p${n}`) }), names = (n) => beginNotes({}, { map: "world", pictures: Array.from({ length: n }, (_, i) => picture(i)) }, 5_000_000 + n).pictures.map((f) => f.split(".")[1]);
  assert.deepEqual(names(3), ["seen1", "seen2", "seen3"]);
  assert.deepEqual(names(7), ["seen1", "seen2", "seen3", "further1", "further2", "further3"]);
});

test("which round is meant", () => {
  const now = 1e12, rounds = [4999, 5000, 3000, 5000].map((points, i) => ({ id: String(i), at: now - 1000 * (9 - i), round: i + 1, points, thoughts: [] })), one = (w) => roundAsked(w, { rounds, now })?.round;
  assert.equal(one("why didn't you get 5,000?"), 3); assert.equal(one("why did you guess there?"), 4); assert.equal(one("why was round 1 not perfect"), 1); assert.equal(one("what went wrong in the second round"), 2);
  assert.equal(roundAsked("why did you guess there", { rounds, now: now + 9e6 }), null);
});

test("questions about a round are told from others", () => {
  for (const w of ["Why didn't you get 5,000?", "why did you guess there?", "how come you pinned it in Peru", "What went wrong in round 3?", "why not 5k"]) assert.ok(asksWhy(w) && asksWhyLater(w), w);
  for (const w of ["why is this score wrong", "why is the sky blue", "guess the word", "get 5,000 points"]) assert.ok(!asksWhyLater(w), w);
});

test("the way through a round that is over is told; before or during a round the same words are a way to play", () => {
  for (const w of ["Walk me through your thinking on that last round", "Talk me through your third guess", "How did you figure out round two", "What gave it away in round one?"]) { assert.ok(asksWhy(w) && asksWhyLater(w), w); assert.equal(styleIn(w), null, w); }
  for (const w of ["Walk me through your thinking", "Explain as you go", "Open GeoGuessr and explain every round", "Play a round and walk me through it", "Explain the formula in this table", "Walk me through setting up a printer"]) assert.ok(!asksWhyLater(w), w);
  assert.equal(styleIn("Walk me through your thinking").set.explain, true); assert.equal(styleIn("Play a round and walk me through your thinking").set.explain, true);
  const rounds = [{ at: 10, round: 1, points: 5000 }, { at: 20, round: 2, points: 3100 }];
  assert.equal(roundAsked("Take me through how you got 5,000 there", { rounds, now: 30 }).round, 1);
});

test("the words that ask for full points switch the profile on, questions do not", () => {
  for (const w of ["get 5k", "Play GeoGuessr and get 5,000 every round", "get the full points", "5000 in each round please", "I want a perfect score", "get 25k", "five thousand every time"]) assert.ok(wantsExact(w), w);
  for (const w of ["play geoguessr", "why didn't you get 5,000?", "how many points is 5,000", "play five rounds"]) assert.ok(!wantsExact(w), w);
});

test("in that profile coordinates of a place that is known only show the map, and no pin is guessed from them", async (t) => {
  const did = [], x = { ax: async () => "1 map Map\n2 button GUESS", windowFrame: async () => ({ x: 0, y: 0, width: 1470, height: 800 }), op: async () => { did.push("map"); throw new Error("no map here"); }, capture: async () => ({ png: Buffer.from("p"), width: 1200 }), key: async (_, k) => did.push(k), dragPoints: async () => {}, clickPoint: async () => did.push("click") };
  const { closeWork, worksClose } = await import("../src/agent/geoguessr/exact.js");
  setExact(x, true); assert.ok(isExact(x)); assert.equal(worksClose(x), false, "off since 30 Dec 2026: slower and not proven better");
  closeWork.on = true; t.after(() => { closeWork.on = false; });
  const r = await runGeo({ pin: [48.1, 2.2], within: 2, because: "x" }, { rt: { engine: { x } } });
  assert.ok(did.includes("map") && !did.includes("space")); assert.match(r.text, /no map here/);
});

test("the true place lies across from the pin about the middle of the map, and is only read after a guess", async () => {
  const [lat, lon] = acrossFrom([46.5, 2.5], [48.109195, 8.231877]);
  assert.ok(Math.abs(lat - 49.66) < 0.05 && Math.abs(lon - 13.964) < 0.01, `${lat}, ${lon}`);
  const x = (ls) => ({ ax: async () => ls.join("\n"), op: async () => ({ url: "https://maps.google.com/maps?ll=48.109195,8.231877&z=7" }) });
  assert.ok(await shownAfter(x(["3 map Map", "4 region Street View", "9 map Map", "12 link Open this area in Google Maps (opens a new window)"]), "Safari", [46.5, 2.5]));
  assert.equal(await shownAfter(x(["3 map Map", "4 link Open this area in Google Maps", "9 map Map"]), "Safari", [46.5, 2.5]), null, "a link of the street picture is never read");
});

test("the true place lies at the distance the page names, not where its frame seems to put it", async () => {
  const { atDistance, kmOf } = await import("../src/agent/geoguessr/notes.js");
  assert.deepEqual(["132 km", "500 m", "1,881 km", null].map(kmOf), [132, 0.5, 1881, null]);
  const near = atDistance([55.2196, 40.7167], [55.0731, 40.3855], "1 m");
  assert.ok(Math.abs(near[0] - 55.2196) < 0.001 && Math.abs(near[1] - 40.7167) < 0.001);
  assert.deepEqual(atDistance([1, 1], [2, 2], null), [2, 2]);
  assert.equal(atDistance([1, 1], null, "5 km"), null);
});
