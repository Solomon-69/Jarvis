import test from "node:test";
import assert from "node:assert/strict";
import { plainRequest } from "../src/agent/intent.js";
import { TASKS } from "../bench/brains/tasks.js";

test("requests as people say them need no model to be recognised", () => {
  for (const s of ["um, so find the notes I made about the trip", "can you put these in a folder", "okay what've I got on my calendar tomorrow", "remind me to call mum at six", "I need you to rename those files"]) assert.ok(plainRequest(s), s);
});

test("talk that is not clearly a request still goes to the check", () => {
  for (const s of ["yeah I told him that yesterday", "um", "the weather was lovely", "she said find someone else", "what a day", "no no it's fine mum", "open"]) assert.ok(!plainRequest(s), s);
});

test("most spoken test tasks pass at once", () => {
  assert.ok(TASKS.filter((t) => plainRequest(t.say)).length >= 7, TASKS.filter((t) => !plainRequest(t.say)).map((t) => t.say).join("\n"));
});
