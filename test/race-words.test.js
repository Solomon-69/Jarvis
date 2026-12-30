// "Play PolyTrack" drives the plan of the first track, and only up to the last checkpoint (30 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runRace, wantsRace } from "../src/agent/native-tools/race.js";
import { ASK, ask, drove, finishCall, forget, remember, remembered, setName } from "../src/agent/native-tools/race-name.js";
import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";

test("the words that mean driving now, and those that do not", () => {
  for (const w of ["Play PolyTrack.", "Open PolyTrack and drive", "Hey Jarvis, play poly track", "please race in PolyTrack", "Poly track.", "Polly track"]) assert.ok(wantsRace(w), w);
  for (const w of ["What is PolyTrack?", "PolyTrack?", "PolyTrack leaderboard", "How do I play PolyTrack", "Open PolyTrack and build a track in the editor", "Play Krillion", "Drive PolyTrack to the finish"]) assert.ok(!wantsRace(w), w);
});

const made = () => ({ name: "Summer 1", best: 22123, legs: [{ plan: { up: [0] }, end: 100, checkpoint: 1 }, { plan: { up: [0] }, end: 100, checkpoint: 2 }, { plan: { up: [0] }, end: 100, checkpoint: 3 }, { plan: { up: [0] }, end: 100, checkpoint: null }] });
const hands = (title, seen = []) => { let at = 0; return { seen, x: { page: async () => ({ url: "https://www.kodub.com/apps/polytrack" }), 
  figures: async (_, areas) => areas.length === 2 ? { text: [{ text: title }] } : ({ text: [{ text: `${at}/3`, height: 9 }, { text: at ? "00:12.300" : "00:00.000", height: 30 }] }), op: async (n, a) => { seen.push([n, a.presses.map((p) => p.key).join(" ")]); at = Math.min(3, at + 1); return { late_us: 1000 }; } } }; };

test("it drives leg by leg to the last checkpoint and never presses the leg to the finish", async () => {
  const h = hands("Summer 1 No record"), r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, made, bring: async () => {}, ways: () => null, known: () => null });
  assert.match(r.text, /^ok: I drove Summer 1 through all 3 checkpoints in 12\.3 seconds.*before the finish line/);
  assert.equal(h.seen.length, 3);
});

test("another track is not driven blind", async () => {
  const h = hands("Winter 2"), r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, made, bring: async () => {}, ways: () => null, known: () => null });
  assert.match(r.text, /^error: another track/); assert.equal(h.seen.length, 0);
});
test("a PolyTrack tab that is open already is used again; a name that comes late is waited for", async () => {
  let looks = 0; const h = hands("Summer 1 No record"), gone = [], figures = h.x.figures;
  h.x.figures = async (app, cut) => { const r = await figures(app, cut); return cut?.length === 2 && cut[0][2] === 0.11 && ++looks < 3 ? { text: [] } : r; };
  h.x.page = async () => ({ url: "https://en.wikipedia.org/wiki/Tide" });
  const r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async (p) => /polytrack/.test(p), go: async (a) => { gone.push(a.url); return { app: "Safari" }; }, made, bring: async () => {}, ways: () => null, known: () => null });
  assert.deepEqual(gone, []); assert.ok(looks >= 3); assert.match(r.text, /^ok: I drove/);
});
const run = (args, h, more) => runRace(args, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, made, bring: async () => {}, ways: () => null, ...more });
test("the first time it says what a finished run means and asks for a name; no key is pressed before the answer", async () => {
  forget(); const h = hands("Summer 1 No record"), kept = [], named = [], more = { known: () => null, keep: (n) => kept.push(n), rename: async (_, app, n) => { named.push(n); return true; } };
  const r = await run(finishCall("Finish the race in PolyTrack"), h, more); assert.equal(r.text, `ok: ${ASK}`); assert.match(ASK, /public list.*forbid software players/); assert.equal(h.seen.length, 0);
  const args = finishCall("Call me Max Power."); assert.deepEqual(args, { finish: true, name: "Max Power" });
  const done = await run(args, h, more); assert.match(done.text, /^ok: I finished Summer 1/); assert.equal(h.seen.length, 4); assert.deepEqual([kept, named], [["Max Power"], ["Max Power"]]);
});
test("once a name is known every race is finished; a name that cannot be set finishes none", async () => {
  const h = hands("Summer 1 No record"); const set = [], more = { known: () => ({ finish: true, name: "Max" }), rename: async (_, app, n) => { set.push(n); return true; } };
  assert.match((await run({}, h, { ...more, where: async () => "Safari 1" })).text, /^ok: I finished/); assert.equal(h.seen.length, 4);
  for (const pid of ["Safari 1", "Safari 2"]) await run({}, hands("Summer 1 No record"), { ...more, where: async () => pid });
  assert.deepEqual(set, ["Max", "Max"]); // once for each start of the browser
  const b = hands("Summer 1 No record"), kept = []; assert.match((await run({ finish: true, name: "Max" }, b, { known: () => null, keep: (n) => kept.push(n), rename: async () => false })).text, /^error: the name Max/); assert.deepEqual([b.seen.length, kept], [0, []]);
});
test("the browser is brought to the front before the name is written", async () => {
  const h = hands("Summer 1 No record"), order = []; await run({}, h, { bring: async (app) => { order.push(`front ${app}`); }, known: () => ({ finish: true, name: "Ann" }), rename: async () => { order.push("name"); return true; }, where: async () => "Safari 7" }); assert.deepEqual(order, ["front Safari", "name"]);
});
test("which words ask for the finish, and what counts as a name", () => {
  forget(); for (const w of ["Finish the race in PolyTrack", "Hey Jarvis, drive PolyTrack to the finish", "set a record in poly track", "Play PolyTrack and finish the race"]) assert.deepEqual(finishCall(w), { finish: true }, w);
  for (const w of ["Play PolyTrack", "What is the record in PolyTrack?", "Finish the race", "finish my essay", "record PolyTrack", "Max"]) assert.equal(finishCall(w), null, w);
  drove(); assert.deepEqual(finishCall("Finish the race"), { finish: true }); assert.equal(finishCall("finish my essay"), null);
  ask(); assert.deepEqual(finishCall("The name in the game."), { finish: true, name: "game" });
  ask(); assert.equal(finishCall("No, never mind"), null); assert.equal(finishCall("Max"), null);
  ask(); assert.equal(finishCall("Open Safari"), null); forget();
  assert.deepEqual(finishCall("change my PolyTrack name to dredz"), { name: "dredz", only: true });
  const f = join(mkdtempSync(join(tmpdir(), "race-")), "polytrack.json"); assert.equal(remembered(f), null); remember("Max", f); assert.equal(remembered(f).name, "Max");
});
test("the name is written into the game's profile and saved twice, as the game wants it", async () => {
  let at = "line", name = "Anonymous", field = "", kept = false; const did = [];
  const page = () => ({ line: "", tracks: "1 button Back\n2 button Official tracks", menu: "1 button Garage\n2 button Play", garage: `1 button Exit\n2 button Save\n3 button Switch Profile\n4 button ${name}\n5 button Paint`, profile: `1 text field Value: https://www.kodub.com\n2 heading Profile\n3 text field Value: ${field}\n4 button Cancel\n5 button Confirm`, asks: `2 heading Profile\n3 text field Value: ${field}\n5 button Save` })[at];
  const x = { figures: async () => ({ scale: 2, text: at === "line" ? [{ text: "Exil", x: 100, y: 20, width: 40, height: 20 }] : [] }), ax: async () => page(), op: async (_, a) => ({ left: a.index, top: 0, width: 0, height: 0 }), key: async () => { field = ""; }, type: async (_, t) => { field += t; },
    clickPoint: async (_, [i, j]) => { if (at === "line") { assert.deepEqual([i, j], [60, 15]); at = "tracks"; return; } const b = page().split("\n").find((l) => l.startsWith(`${i} `)).replace(/^\d+ /, ""); did.push(b);
      if (b === "button Exit") at = at === "line" ? "tracks" : "menu"; else if (b === "button Back") at = "menu"; else if (b === "button Garage") at = "garage"; else if (b === "button Anonymous") { at = "profile"; field = name; } else if (b === "button Confirm") { name = field; at = "garage"; } else if (b === "button Save") { if (at === "asks") { kept = true; at = "garage"; } else at = kept ? "garage" : "asks"; } } };
  assert.equal(await setName(x, "Safari", "dredz", { wait: async () => {} }), true); assert.deepEqual([name, kept, at], ["dredz", true, "menu"]); assert.ok(did.length < 14, did.join());
});
test("from the game's menu it presses Play and the track, then drives", async () => {
  const h = hands("Summer 1 No record"), hit = [], figures = h.x.figures; let page = ["12 button Garage\n13 button Play\n14 button Terms & Privacy", "20 button Official tracks\n21 button Summer 1 01:35.340\n22 button Summer 2 No record", ""];
  h.x.ax = async () => page[0]; h.x.clickPoint = async (_, p) => { hit.push(p[0]); page = page.slice(1); };
  const op = h.x.op; h.x.op = async (n, a) => (n === "element" ? { left: a.index, top: 0, width: 0, height: 0 } : op(n, a)); h.x.figures = async (app, c) => (page[0] ? { text: [] } : figures(app, c));
  const r = await runRace({}, { rt: { engine: { x: h.x } }, front: async () => ({ name: "Safari" }), wait: async () => {}, back: async () => false, made, bring: async () => {}, ways: () => null, known: () => null });
  assert.deepEqual(hit, [13, 21]); assert.match(r.text, /^ok: I drove Summer 1/);
});
