// "Create a new desktop" may be the start of "… folder named Summer photos" (src/agent/live/plan.js): such a thing waits a little longer while somebody speaks.
process.env.OPENSKYDIVE_INSTANT = "1"; process.env.OPENSKYDIVE_LIVE = "1";
import { test } from "node:test";
import assert from "node:assert/strict";
const { planPart } = await import("../src/agent/live/plan.js");
const find = (n) => ["Notes", "Safari", "Calendar", "Music", "Calculator"].find((a) => a.toLowerCase() === String(n).toLowerCase()) ?? null;
const { instantPlan } = await import("../src/agent/instant.js"), plan = (t) => instantPlan(t, { find, os: "darwin" }), ends = (t) => planPart(t, {}, { plan })?.ends;

test("a thing that often stands before another one waits, everything else is as quick as before", () => {
  for (const t of ["create a new desktop", "make me a new space", "show me my desktop", "remove the last desktop"]) assert.equal(ends(t), true, t);
  for (const t of ["open Notes", "open Calendar", "open Music", "open Calculator", "open a new tab"]) assert.ok(!ends(t), t);
});
