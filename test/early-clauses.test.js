import { test } from "node:test";
import assert from "node:assert/strict";
import { EarlyClauses, finished } from "../src/agent/early-clauses.js";
import { instantPlan } from "../src/agent/instant.js";

const find = (n) => ["Notes", "Safari"].find((a) => a.toLowerCase() === n.trim().toLowerCase()) ?? null;
const plan = (t) => instantPlan(t, { find, os: "darwin" });
const made = () => { const did = [], c = new EarlyClauses((w) => did.push(w), { plan }); return { c, did, say: (...p) => p.forEach((t) => c.heard("t1", t)) }; };

test("a part is over once the next one has begun, and only harmless parts count", () => {
  assert.deepEqual(finished("turn the volume to 30", plan), []);
  assert.deepEqual(finished("turn the volume to 30 and open", plan), ["turn the volume to 30"]);
  assert.deepEqual(finished("open Notes and hide the dock and write", plan), ["open Notes"], "what stays changed waits for the whole sentence");
  for (const t of ["search for cats and dogs", "delete hello.txt and open Notes", "make a note called milk and eggs", "close this window and open Notes", "turn the volume to 30 and no wait"]) assert.deepEqual(finished(t, plan), [], t);
});

test("each part is done once, while the sentence goes on, and the run gets the rest", () => {
  const { c, did, say } = made();
  say("turn the volume", "turn the volume to 30", "turn the volume to 30 and", "turn the volume to 30 and open", "turn the volume to 30 and open notes");
  assert.deepEqual(did, ["turn the volume to 30"]);
  say("turn the volume to 30 and open notes and write", "turn the volume to 30 and open notes and write a letter");
  assert.deepEqual(did, ["turn the volume to 30", "open notes"]);
  assert.deepEqual(c.left("Turn the volume to 30 and open Notes and write a letter to Anna."), { rest: "write a letter to Anna.", did: ["turn the volume to 30", "open notes"] });
  assert.deepEqual(c.left("Turn the volume to 30 and open Notes and write a letter to Anna.").did, [], "used once");
});

test("a word heard wrong is not acted on, and another sentence keeps its words", () => {
  const { c, did, say } = made();
  say("turn the volume to 13 and", "turn the volume to 30 and open", "turn the volume to 30 and open notes");
  assert.deepEqual(did, ["turn the volume to 30"]);
  assert.deepEqual(c.left("What time is it"), { rest: "What time is it", did: [] });
});
