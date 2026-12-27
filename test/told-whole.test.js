// Nothing of a sentence gets lost between the words as they were read early and the words as they are cut at the end (src/agent/live/live.js since, toldAll).
import test from "node:test";
import assert from "node:assert/strict";
import { Live } from "../src/agent/live/live.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const START = "I'm taking my mum to Edinburgh, so please look up how tall Arthur's Seat is, and look up how many steps the Scott Monument has, then open Google Maps at the Royal";
const WHOLE = `${START} Mile, and when you've got all of that, write both answers on a new page with the title Edinburgh with Mum.`;

/** A sentence that is read early as three parts, of which Jarvis does two, and an AI that writes down what it is told. */
function setUp({ over = false } = {}) {
  const told = [], read = { parts: [{ text: "look up how tall Arthur's Seat is", plain: true }, { text: "look up how many steps the Scott Monument has", plain: true }, { text: "open Google Maps at the Royal", plain: false }] };
  const run = { steer: (w) => told.push(w), stop() {}, stats: { tool_calls: 1 }, result: over ? { ok: true } : null };
  const live = new Live({ act: async () => ({ ok: true, text: "ok" }), plan: (w) => (/^look up/.test(w) ? { calls: [{ name: "search_tab", args: { url: w } }] } : null), agent: (words) => { told.push(words); return run; }, understand: { peek: (w) => (w.includes("Royal") ? read : null), read: async () => null } });
  return { live, told };
}

test("the end of the sentence reaches the AI that began in the middle of it", async () => {
  const { live, told } = setUp();
  live.heard("k", START, { quiet: true }); await wait(1100);
  assert.equal(told[0], "open Google Maps at the Royal");
  live.heard("k", WHOLE); const s = live.settle(WHOLE);
  assert.ok(s.agentRun); assert.match(told.slice(1).join(" "), /Mile/); assert.match(told.slice(1).join(" "), /write both answers on a new page with the title Edinburgh with Mum/);
  assert.ok(!told.slice(1).join(" ").includes("look up how tall"), "what is done is not told again");
});
test("when nothing of it can be found again, the AI gets the whole sentence", async () => {
  const { live, told } = setUp();
  live.heard("k", START, { quiet: true }); await wait(1100);
  const other = "I'm taking my mum to Edinburgh, so please look up how tall Arthur's Seat is, and show me the Royal Mile on a map, and write both answers down."; live.settle(other);
  assert.match(told.join(" "), /This is all of it: “.*write both answers down/);
});
test("an AI that was over before the sentence was: the rest is a request of its own", async () => {
  const { live } = setUp({ over: true });
  live.heard("k", START, { quiet: true }); await wait(1100);
  const s = live.settle(WHOLE); assert.equal(s.agentRun, undefined); assert.equal(s.rest, WHOLE); assert.match(s.note(), /over already: open Google Maps at the Royal/);
});
