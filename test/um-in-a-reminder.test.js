import { test } from "node:test";
import assert from "node:assert/strict";
import { instantPlan, unhemmed } from "../src/agent/instant.js";
import { settled } from "../src/agent/settled.js";

test("an um is no part of a reminder", () => {
  assert.equal(unhemmed("Remind me to um water the cactus tomorrow at uh half past nine."), "Remind me to water the cactus tomorrow at half past nine.");
  assert.equal(unhemmed("Remind me to, um, call Umberto, uh, tomorrow"), "Remind me to call Umberto tomorrow");
  assert.equal(unhemmed("type um in the box"), "type um in the box");
  const a = instantPlan("Remind me to um water the cactus tomorrow at uh half past nine.", { os: "darwin", find: () => null }).rounds[0][0].args;
  assert.equal(a.title, "water the cactus"); assert.equal(a.due_time, "09:30");
});
test("no wait heard as no weight", () => {
  assert.equal(settled("book it on Sunday at no weight on Monday at ten"), settled("book it on Sunday at no wait on Monday at ten"));
  assert.equal(settled("there is no weight limit"), "there is no weight limit");
});
test("a day taken back in a reminder", () => {
  const a = instantPlan("Remind me to water the cactus on Sunday at no wait on Monday at ten.", { os: "darwin", find: () => null }).rounds[0][0].args;
  assert.equal(a.title, "water the cactus"); assert.equal(a.due_time, "10:00"); assert.equal(new Date(`${a.due_date}T12:00`).getDay(), 1);
});
