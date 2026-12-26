import test from "node:test";
import assert from "node:assert/strict";
import { apart } from "../src/agent/next.js";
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
  const weather = runs.said(first.id, "what is the weather in Paris"), jazz = runs.said(first.id, "open Spotify and play some jazz");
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
