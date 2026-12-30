// The Mac runs short of memory while Jarvis opens things (src/agent/running-short.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { RunningShort, heaviest } from "../src/agent/running-short.js";

const PS = "  90000 /Applications/Safari.app/Contents/MacOS/Safari\n 400000 /Applications/Google Chrome.app/Contents/Frameworks/x\n 300000 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome\n 900000 /Applications/Jarvis.app/Contents/MacOS/Jarvis\n 999999 /usr/libexec/logd";
const at = (level) => { let t = 1e6; const s = new RunningShort({ os: "darwin", now: () => t, run: async (c) => (/sysctl/.test(c) ? `${level}\n` : PS) }); return { s, later: (ms) => { t += ms; } }; };

test("a Mac that runs short is said once in half an hour, with the app that uses the most", async () => {
  const { s, later } = at(2), ev = { name: "show_app", state: "started" };
  assert.equal(heaviest(PS), "Google Chrome");
  await s.see(ev); assert.match(s.line(), /running short of memory: Google Chrome uses the most/); assert.equal(s.line(), "");
  assert.equal(s.see(ev), null); later(31 * 60_000); await s.see(ev); assert.match(s.line(), /short/);
});

test("nothing is said while there is room, for a step that opens nothing, or long after", async () => {
  const { s } = at(1); await s.see({ name: "show_app", state: "started" }); assert.equal(s.line(), "");
  const b = at(4); assert.equal(b.s.see({ name: "in_front", state: "started" }), null); assert.equal(b.s.line(), "");
  await b.s.see({ name: "web_go", state: "started" }); b.later(60_000); assert.equal(b.s.line(), "");
});

test("the sentence is set off from an answer without a full stop", async () => {
  const s = new RunningShort({ run: async () => "", now: () => 1 });
  s.line = () => " Your Mac is running short of memory.";
  assert.equal(s.after("Calculator is open"), "Calculator is open. Your Mac is running short of memory.");
  assert.equal(s.after("Done."), "Done. Your Mac is running short of memory.");
  s.line = () => ""; assert.equal(s.after("Calculator is open"), "Calculator is open");
});
