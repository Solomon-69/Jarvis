// "Wait", "pause", "hold on": the task ends at once, without a model; words that go on to say something else do not end it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HALTING, haltsNow } from "../src/agent/halt.js";
import { RunManager } from "../src/agent/runs.js";

const STOPS = ["stop", "Stop!", "wait", "Wait, wait!", "wait a second", "hold on", "Hold on a moment.", "hang on", "pause", "pause the game", "leave GeoGuessr", "Leave Geo Guesser", "Jarvis, stop", "stop, Jarvis",
  "no, stop", "ok stop please", "stop right there", "stop playing", "that's enough", "cancel that", "freeze", "Stop what you’re doing", "arrête", "attends", "espera", "one moment"];
const GOES_ON = ["", "stop the music", "pause the video", "wait until it has loaded", "wait, make it blue", "no", "ok", "please", "hold the shift key", "stop at the next sign", "cancel my meeting at three", "leave it as it is",
  "don't stop", "freeze the top row", "enough money for two", "no, the cheaper ones", "stop sign", "close GeoGuessr", "pause for two seconds between the slides", "now"];

test("words that only mean stop are known, and longer requests are not taken for them", () => {
  for (const t of STOPS) assert.equal(haltsNow(t), true, t);
  for (const t of GOES_ON) assert.equal(haltsNow(t), false, t);
});

test("the app knows the same words", () => {
  const swift = readFileSync(new URL("../app/Sources/OpenSkydive/WakePhrase.swift", import.meta.url), "utf8");
  const theirs = /static let halting = #"(.*)"#/.exec(swift)?.[1];
  assert.equal(theirs, HALTING);
});

function busy() {
  const runs = Object.create(RunManager.prototype), run = { id: "r1", instruction: "play GeoGuessr", closed: new Promise(() => {}), stops: 0, stop() { this.stops++; this.result = { state: "stopped" }; } };
  Object.assign(runs, { rt: {}, line: [{ stopped: false }], runs: new Map([["r1", run]]), active: run, steered: [], talker: { ask: async () => { throw new Error("a model was asked"); } } });
  runs.steer = (id, text) => { runs.steered.push(text); return runs.active; };
  return { runs, run };
}

test("said during a task they end it and what waits behind it, and no model is asked", async () => {
  for (const words of ["wait", "pause", "hold on", "leave GeoGuessr"]) {
    const { runs, run } = busy();
    assert.equal(await runs.said("r1", words), run, words);
    assert.deepEqual([run.stops, runs.line[0].stopped, runs.steered], [1, true, []], words);
  }
});

test("a task that is over is not ended again: the words go the usual way", async () => {
  const { runs, run } = busy();
  run.result = { state: "done" };
  await runs.said("r1", "stop");
  assert.deepEqual([run.stops, runs.steered], [0, ["stop"]]);
});
