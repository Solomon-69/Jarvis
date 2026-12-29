import test from "node:test";
import assert from "node:assert/strict";
import { apart, replaces } from "../src/agent/next.js";
import { RunManager } from "../src/agent/runs.js";

const RUNNING = "research the best rowing machines and write a note about them";

test("words during a task that ask for something else are told from corrections of it", () => {
  for (const t of ["what is the weather in Paris", "open Spotify and play some jazz", "meanwhile look up train times to Lyon", "remind me to call mum at six", "when you're done, tidy my downloads"]) assert.equal(apart(t, RUNNING), true, t);
  for (const t of ["no, the cheaper ones", "make it shorter", "also add the prices", "sort them by price", "put it in Notes", "use only French websites", "stop"]) assert.equal(apart(t, RUNNING), false, t);
});

function line() {
  const runs = Object.create(RunManager.prototype), begun = [];
  Object.assign(runs, { rt: {}, line: [], runs: new Map(), active: null, steered: [] });
  const task = (words) => { let end; const run = { id: words, instruction: words, closed: new Promise((r) => { end = r; }), stop() { this.finish("stopped"); }, finish(s = "done") { this.result = { state: s }; end(); } }; runs.active = run; runs.runs.set(words, run); return run; };
  runs.start = (words) => { begun.push(words); return task(words); };
  runs.steer = (id, text) => { runs.steered.push(text); return runs.active; };
  return { runs, begun, task };
}

test("requests said during a task are done one after the other, and a correction still goes to the task", async () => {
  const { runs, begun, task } = line(), first = task(RUNNING);
  const weather = runs.said(first.id, "what is the weather in Paris"), jazz = runs.said(first.id, "and open Spotify and play some jazz");
  runs.said(first.id, "no, the cheaper ones");
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([begun, runs.steered], [[], ["no, the cheaper ones"]]);
  first.finish();
  const second = await weather;
  assert.deepEqual(begun, ["what is the weather in Paris"]);
  second.finish();
  (await jazz).finish();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([begun.length, runs.line.length], [2, 0]);
});

test("stop drops what waits in line", async () => {
  const { runs, begun, task } = line(), first = task(RUNNING), next = runs.said(first.id, "what is the weather in Paris");
  runs.stop();
  assert.equal(await next, null);
  assert.deepEqual(begun, []);
});

test("a question is answered beside the task, also while pictures at the pointer are switched off", async () => {
  const { runs, task } = line(), first = task(RUNNING), told = [];
  Object.assign(runs, { publish: (e) => told.push(e.text), memory: { load: () => [] }, talker: { ask: async (w) => (/viaduct/.test(w) ? "One carries a road, the other water." : "WORK") } });
  const off = { point: { shots: false } }; // sent with every word then: no place is pointed at (26 Dec 2026: every question waited in line)
  await runs.said(first.id, "What's the difference between a viaduct and an aqueduct?", off);
  assert.deepEqual([told, runs.steered, runs.line.length], [["One carries a road, the other water."], [], 0]);
  await runs.said(first.id, "What's the difference between a viaduct and an aqueduct? And do the Brooklyn Bridge too, please.", off);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([told.length, runs.steered, runs.line.length], [2, ["And do the Brooklyn Bridge too, please."], 0]);
});

test("a question right behind a task that waits for an instant action leaves that task alone", async () => {
  // 27 Dec 2026: "Go to the site and play", then a question while the page was still loading. The question's run stopped the game before its first move.
  const { runs, begun, task } = line(), site = task("go to the site"), seen = [];
  site.instant = true;
  runs.threads = { current: null };
  runs.said = async (id, text) => { seen.push([id, text]); return runs.active; };
  const steer = RunManager.prototype.steer.bind(runs);
  const game = steer(site.id, "do the aim trainer, then the chimp test"), question = steer(site.id, "don't stop, but how much money is left");
  site.finish();
  assert.equal((await game).id, "do the aim trainer, then the chimp test");
  await question;
  assert.deepEqual([begun, seen], [["do the aim trainer, then the chimp test"], [["do the aim trainer, then the chimp test", "don't stop, but how much money is left"]]]);
  assert.equal(runs.active.result, undefined);
});

test("a game never ends by itself: a request for something else takes its place at once, and nothing goes back to it", async () => {
  // 27 Dec 2026: "play GeoGuessr", said while the aim training ran, waited behind it for ever.
  const AIM = "Play the aim trainer until I tell you to stop";
  for (const t of ["Play GeoGuessr", "Open GeoGuessr and play it", "Can you do a round of GeoGuessr for me?", "Go to GeoGuessr", "No, play GeoGuessr instead", "Stop that and play chess", "Please open Notes and write a shopping list", "Search for cheap flights to Rome", "I want to play GeoGuessr now"]) assert.equal(replaces(t, AIM), true, t);
  for (const t of ["Faster please", "Play another round", "Go to level 8", "Start over", "Aim more to the left", "Play the aim trainer again", "Don't stop, but what's the weather", "When you're done, play GeoGuessr", "Click the start button", "Play it full screen"]) assert.equal(replaces(t, AIM), false, t);
  for (const r of [RUNNING, "write a report about board games", "make a list of films and play lists", "tidy my downloads"]) assert.deepEqual([replaces("Open GeoGuessr", r), replaces("Open GeoGuessr when you are done", r)], [true, false], r); // the newest order counts (29 Dec 2026)
});

test("twenty changes between tasks: what was asked last is always what runs", async () => {
  const wants = ["Play the aim trainer", "Play GeoGuessr", "Do the number memory test", "Open GeoGuessr and play a round", "Play chess against the computer", "Play the aim trainer until I say stop", "Go to GeoGuessr and play", "Play 2048", "Play GeoGuessr", "Practise the typing test",
    "Play sudoku", "Play the aim trainer", "Play GeoGuessr", "Start the reaction test", "Play wordle", "Play GeoGuessr", "Play the aim trainer", "Play minesweeper", "Play GeoGuessr", "Play the aim trainer", "Open Notes and write a shopping list"];
  const { runs, begun, task } = line();
  const start = runs.start; runs.start = (words) => { runs.active?.finish("stopped"); return start(words); }; // as RunManager.start does
  let now = task(wants[0]);
  for (const w of wants.slice(1)) { const before = now; now = await runs.said(before.id, w); assert.deepEqual([now.id, before.result?.state, runs.active.id, runs.steered.length], [w, "stopped", w, 0]); }
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([begun, runs.line.length, runs.active.id], [wants.slice(1), 0, wants.at(-1)]);
});

test("the newest order replaces a task with an end too; what is added waits in line", () => {
  const long = "Research four hotels in Lisbon and write a table of them in Pages";
  for (const t of ["Open the weather", "Play some music", "Open YouTube"]) assert.equal(replaces(t, long), true, t);
  for (const t of ["What's the news today?", "And remind me to call Dad", "Remind me to call Dad when you're done", "After that open the weather", "Also play some music", "Open the weather as well", "Make the first one bold", "Add a fifth hotel in Pages"]) assert.equal(replaces(t, long), false, t);
});
