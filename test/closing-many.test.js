// "Close all the other … tabs": nothing that closes many things begins before the sentence is over (three-steps, 27 Dec 2026: every other app was asked to quit).
import test from "node:test";
import assert from "node:assert/strict";
import { Live } from "../src/agent/live/live.js";
import { instantPlan } from "../src/agent/instant.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const plan = (s) => instantPlan(s, { find: () => null });
function setUp() {
  const done = [];
  const live = new Live({ act: async (call) => { done.push(call?.args?.do ?? call?.name ?? JSON.stringify(call)); return { ok: true, text: "ok" }; }, plan: (w) => { const p = plan(w); return p ? { calls: p.rounds.flat(), ends: true } : null; }, agent: () => null });
  return { live, done };
}

test("'all the other' without its noun is no order yet, with it or as 'the others' it is", () => {
  for (const s of ["close all the other", "Close all the other.", "close all other", "quit all the other", "hide all the other", "close all the remaining"]) assert.equal(plan(s), null, s);
  for (const s of ["close all the other apps", "close everything else", "close all the apps"]) assert.equal(plan(s)?.rounds[0][0].args.do, "close_all", s);
});
test("closing many things waits for the end of the sentence, however long the voice pauses", async () => {
  for (const s of ["close everything else", "close all the other apps"]) {
    const { live, done } = setUp();
    live.heard("k", s, { quiet: true }); await wait(1600);
    assert.deepEqual(done, [], s);
  }
});
