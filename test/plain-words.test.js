import test from "node:test";
import assert from "node:assert/strict";
import { instantPlan } from "../src/agent/instant.js";

const calls = (s) => instantPlan(s, { os: "darwin", find: (n) => (/^(notes|spotify|safari)$/i.test(n) ? n : null) })?.rounds.flat().map((c) => `${c.name} ${Object.values(c.args).join(" ")}`);

test("spoken settings run without a model, whatever is wrapped around them", () => {
  assert.deepEqual(calls("right we're watching a film so make the screen dark and turn the sound up to like eighty, no seventy, seventy's fine"), ["mac control dark mode on", "mac_settings 70"]);
  assert.deepEqual(calls("um can you make it dark"), ["mac control dark mode on"]);
  assert.deepEqual(calls("turn the volume down a bit please"), ["mac_settings down"]);
  assert.deepEqual(calls("set the volume to twenty five"), ["mac_settings 25"]);
});

test("words to write, and anything left over, go to the brain", () => {
  assert.deepEqual(calls("make a note saying um turn the volume down"), ["new_note um turn the volume down"]);
  for (const s of ["make it dark like the photo I sent Ana", "turn the sound up to seventy and tell Leo I'm ready", "make the title dark blue"]) assert.equal(calls(s), undefined, s);
});
