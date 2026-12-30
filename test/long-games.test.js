// A long game (2048, a race) must never make Jarvis deaf: Solomon, 30 Dec 2026, "whenever jarvis is working on 2048 it never listens to anything else".
import test from "node:test";
import assert from "node:assert/strict";
import { RunManager } from "../src/agent/runs.js";
import { instantPlan } from "../src/agent/instant.js";
import { Live } from "../src/agent/live/live.js";
import { planPart } from "../src/agent/live/plan.js";
import { besideTask, pauseLong, resumed } from "../src/agent/long.js";

const tick = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));
function playing(answer = null) {
  const runs = Object.create(RunManager.prototype), said = [], begun = [];
  let over; const run = { id: "g1", instruction: "play 2048", instant: true, long: { name: "tiles", args: { until: 2048 } }, stops: 0, closed: new Promise((ok) => (over = ok)), stop() { this.stops++; this.stopped = true; setTimeout(() => { this.result = { state: "stopped" }; over(); }, 5); } };
  Object.assign(runs, { rt: { cfg: {}, tiles: { until: 2048 } }, brains: {}, line: [], runs: new Map([["g1", run]]), active: run, publish: (e) => said.push(e), talker: answer === null ? null : { ask: async () => answer }, early: { into: (_, c) => c } });
  runs.start = (text) => { const next = { id: `n${begun.length}`, instruction: text, stoppedBefore: run.stops, ended: !!run.result, closed: Promise.resolve(), result: { state: "done" } }; begun.push(next); runs.active = next; return next; };
  return { runs, run, said, begun };
}

test("a game is never begun from half a sentence: it waits for the whole one and is a request of its own, with a stop", () => {
  const did = [], live = new Live({ act: async (calls) => { did.push(...calls.map((c) => c.name)); return { ok: true, text: "Done." }; }, plan: planPart });
  live.heard(1, "go and play 2048 as fast", { first: true, quiet: true }); live.heard(1, "go and play 2048 as fast as you can", { first: true, quiet: true, final: true });
  assert.deepEqual(did, []); assert.equal(live.settle("go and play 2048 as fast as you can"), null);
});
test("stop, wait and pause end it at once; no model is asked and nothing waits in line", async () => {
  for (const w of ["stop", "wait", "pause", "stop playing", "stop the game", "stop playing 2048"]) { const { runs, run, begun } = playing("WORK"); const t = Date.now(); await runs.said("g1", w); assert.equal(run.stops, 1, w); assert.equal(begun.length, 0, w); assert.ok(Date.now() - t < 100, w); }
});
test("a question is answered while the game goes on", async () => {
  const { runs, run, said, begun } = playing("It is Wednesday."); await runs.said("g1", "which day is it today");
  assert.equal(run.stops, 0); assert.equal(begun.length, 0); assert.equal(said.find((e) => e.type === "aside")?.text, "It is Wednesday.");
});
test("a new task pauses the game first, is done at once, and then Jarvis says that the game can go on; go on plays on", async () => {
  const { runs, run, said, begun } = playing("WORK"); await runs.said("g1", "open Maps");
  assert.equal(run.stops, 1); assert.deepEqual(begun.map((b) => [b.instruction, b.ended]), [["open Maps", true]]);
  await tick(900); assert.match(said.find((e) => e.type === "aside")?.text ?? "", /go on/i);
  assert.equal(resumed(runs, "go on"), "play 2048"); assert.equal(resumed(runs, "go on"), null, "once");
});
test("stopped by the app itself, without the words coming here: go on still plays on", () => { const { runs } = playing(); runs.stop("g1"); assert.equal(resumed(runs, "Go on."), "play 2048"); });
test("the goal of the running game can be changed", async () => {
  const { runs, run, begun } = playing("WORK"); await runs.said("g1", "play until 8192");
  assert.equal(run.stops, 0); assert.equal(begun.length, 0); assert.equal(runs.rt.tiles.until, 8192);
  runs.rt.tiles.until = 2048; await runs.said("g1", "Play until 89-2."); assert.equal(runs.rt.tiles.until, 8192, "a digit was not heard");
});
test("a second game takes over from the first, which has ended before it begins", async () => {
  const { runs, run, begun } = playing("WORK"); await runs.said("g1", "play 2048");
  assert.equal(run.stops, 1); assert.deepEqual(begun.map((b) => [b.instruction, b.ended]), [["play 2048", true]]);
});
test("a part done while they still speak pauses the game too; the volume does not", async () => {
  const { runs, run } = playing(); await pauseLong(runs, [{ name: "mac_settings", args: { volume: "20" } }]); assert.equal(run.stops, 0);
  await pauseLong(runs, [{ name: "show_app", args: { app: "Maps" } }]); assert.equal(run.stops, 1); assert.ok(run.result);
});
test("the time and what was done already while they spoke leave the game alone", async (t) => {
  const was = process.env.OPENSKYDIVE_INSTANT; process.env.OPENSKYDIVE_INSTANT = "1"; t.after(() => { if (was === undefined) delete process.env.OPENSKYDIVE_INSTANT; else process.env.OPENSKYDIVE_INSTANT = was; });
  const { runs, run, begun, said } = playing("WORK"); await runs.said("g1", "What time is it?"); await tick(50);
  assert.equal(run.stops, 0); assert.equal(begun.length, 0); assert.ok(said.some((e) => e.type === "aside" && /\d/.test(e.text)));
  runs.live = { settle: () => ({ rest: "", did: ["turn the volume down"] }) }; await runs.said("g1", "Turn the volume down."); assert.equal(run.stops, 0); assert.equal(begun.length, 0);
});

test("the time, a sum and the volume are done beside any other task (GeoGuessr), which goes on; anything else is not taken here", () => {
  const plan = (t) => instantPlan(t, { find: () => null, os: "darwin" }), did = [], aside = (_, t) => !!did.push(t);
  const runs = { active: { id: "geo", instruction: "play GeoGuessr" } };
  for (const w of ["What time is it?", "Turn the volume down.", "What is 12 times 4?", "Next song."]) assert.equal(besideTask(runs, w, null, { plan, aside })?.id, "geo", w);
  assert.equal(did.length, 4);
  for (const w of ["Stop.", "Open Maps.", "Play Krillion.", "Write a letter."]) assert.equal(besideTask(runs, w, null, { plan, aside }), null, w);
  runs.live = { settle: () => ({ did: ["volume"], rest: "" }) };
  assert.equal(besideTask(runs, "Turn the volume down.", null, { plan, aside })?.id, "geo"); assert.equal(did.length, 4, "done while they spoke: not twice");
  for (const active of [null, { id: "a", instant: true }, { id: "b", result: {} }, { id: "c", stopped: true }]) assert.equal(besideTask({ active }, "What time is it?", null, { plan, aside }), null);
});
test("the volume, turned down while they still spoke, leaves the task at work that hears the sentence", async () => {
  const { runs, run, begun } = playing(); Object.assign(run, { instant: false, long: null, instruction: "play GeoGuessr" });
  runs.live = { settle: () => ({ did: ["turn the volume down"], rest: "", idle: Promise.resolve(), verdict: () => ({ ok: true, text: "Done." }) }) };
  assert.equal(await runs.said("g1", "Turn the volume down."), run); assert.equal(run.stops, 0); assert.equal(begun.length, 0);
});
