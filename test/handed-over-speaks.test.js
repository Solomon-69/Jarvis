// The answer of a task handed to ChatGPT or Claude is spoken; it never was (28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { SpokenLines } from "../src/agent/tts.js";

test("a handed-over task says its answer and nothing else", async () => {
  const said = [], runs = { runs: new Map([["a", { speak: true, answerOnly: true, instruction: "make a table" }], ["b", { speak: false, answerOnly: true }]]), voice: { hearRun() {} }, rt: {} };
  const lines = new SpokenLines(runs); lines.say = (id, text) => { said.push([id, text]); };
  for (const run_id of ["a", "b"]) for (const ev of [{ type: "status", state: "planning" }, { type: "tool", state: "started", name: "open_app", args: { app: "Safari" } }, { type: "final", text: "The table is in Documents." }]) lines.observe({ run_id, ...ev });
  await new Promise((r) => setTimeout(r, 1100));
  assert.deepEqual(said, [["a", "The table is in Documents."]]);
});
