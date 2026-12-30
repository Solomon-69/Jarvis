// "Play PolyTrack" drives the plan of the first track, and only up to the last checkpoint (30 Dec 2026).
import { test } from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import assert from "node:assert/strict";
import { botName, runRace, wantsRace } from "../src/agent/native-tools/race.js";

test("the words that mean driving now, and those that do not", () => {
  for (const w of ["Play PolyTrack.", "Open PolyTrack and drive", "Hey Jarvis, play poly track", "please race in PolyTrack", "Poly track.", "Polly track"]) assert.ok(wantsRace(w), w);
  for (const w of ["What is PolyTrack?", "PolyTrack?", "PolyTrack leaderboard", "How do I play PolyTrack", "Open PolyTrack and build a track in the editor", "Play Krillion", "Drive PolyTrack to the finish"]) assert.ok(!wantsRace(w), w);
});

const made = () => ({ name: "Summer 1", best: 22123, legs: [{ plan: { up: [0] }, end: 100, checkpoint: 1 }, { plan: { up: [0] }, end: 100, checkpoint: 2 }, { plan: { up: [0] }, end: 100, checkpoint: 3 }, { plan: { up: [0] }, end: 100, checkpoint: null }] });
const hands = (title, seen = []) => { let at = 0; return { seen, x: { page: async () => ({ url: "https://www.kodub.com/apps/polytrack" }), 
  figures: async (_, areas) => areas.length === 1 ? { text: [{ text: title }] } : ({ text: [{ text: `${at}/3`, height: 9 }, { text: at ? "00:12.300" : "00:00.000", height: 30 }] }), op: async (n, a) => { seen.push([n, a.presses.map((p) => p.key).join(" ")]); at = Math.min(3, at + 1); return { late_us: 1000 }; } } }; };

test("it drives leg by leg to the last checkpoint and never presses the leg to the finish", async () => {
  const h = hands("Summer 1 No record"), r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, made, bot: () => null });
  assert.match(r.text, /^ok: I drove Summer 1 through all 3 checkpoints in 12\.3 seconds.*before the finish line/);
  assert.equal(h.seen.length, 3);
});

test("another track is not driven blind", async () => {
  const h = hands("Winter 2"), r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, made, bot: () => null });
  assert.match(r.text, /^error: another track/); assert.equal(h.seen.length, 0);
});
test("a PolyTrack tab that is open already is used again; a name that comes late is waited for", async () => {
  let looks = 0; const h = hands("Summer 1 No record"), gone = [], figures = h.x.figures;
  h.x.figures = async (app, cut) => { const r = await figures(app, cut); return cut?.length === 1 && cut[0][2] === 0.11 && ++looks < 3 ? { text: [] } : r; };
  h.x.page = async () => ({ url: "https://en.wikipedia.org/wiki/Tide" });
  const r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async (p) => /polytrack/.test(p), go: async (a) => { gone.push(a.url); return { app: "Safari" }; }, made, bot: () => null });
  assert.deepEqual(gone, []); assert.ok(looks >= 3); assert.match(r.text, /^ok: I drove/);
});
test("the finish line is only crossed where the user of this Mac allowed it, under a name that says bot", async () => {
  const dir = mkdtempSync(join(tmpdir(), "race-")), file = join(dir, "polytrack-bot.json"); assert.equal(botName(file), null);
  for (const [o, name] of [[{ finish: true, name: "Jarvis Bot" }, "Jarvis Bot"], [{ finish: true, name: "Sam" }, null], [{ name: "Jarvis Bot" }, null]]) { writeFileSync(file, JSON.stringify(o)); assert.equal(botName(file), name); }
  const h = hands("Summer 1 No record"), r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, made, bot: () => "Jarvis Bot" });
  assert.equal(h.seen.length, 4); assert.match(r.text, /^ok: I finished Summer 1 in 12\.3 seconds, under the name “Jarvis Bot”/);
});
test("from the game's menu it presses Play and the track, then drives", async () => {
  const h = hands("Summer 1 No record"), hit = [], figures = h.x.figures; let page = ["12 button Garage\n13 button Play\n14 button Terms & Privacy", "20 button Official tracks\n21 button Summer 1 01:35.340\n22 button Summer 2 No record", ""];
  h.x.ax = async () => page[0]; h.x.clickPoint = async (_, p) => { hit.push(p[0]); page = page.slice(1); };
  const op = h.x.op; h.x.op = async (n, a) => (n === "element" ? { left: a.index, top: 0, width: 0, height: 0 } : op(n, a)); h.x.figures = async (app, c) => (page[0] ? { text: [] } : figures(app, c));
  const r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, made, bot: () => null });
  assert.deepEqual(hit, [13, 21]); assert.match(r.text, /^ok: I drove Summer 1/);
});
