// "Never mind" at the end takes the whole request back (src/agent/instant.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { backPlan } from "../src/agent/instant.js";

test("a request taken back in the same breath is not done", () => {
  for (const t of ["Open Font Book, never mind.", "Open Notes. Never mind.", "Turn the volume to ten, no wait, never mind"]) assert.deepEqual(backPlan(t)?.rounds, [], t);
  for (const t of ["Open Notes, never mind, open Safari", "Open Notes", "play Never Mind", "never mind", "Search for the album Nevermind"]) assert.equal(backPlan(t), null, t);
});
