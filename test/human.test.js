// The final text of a run in words anyone can read (src/agent/human.js).
import test from "node:test";
import assert from "node:assert/strict";
import { humanFinal, isTechnical } from "../src/agent/human.js";

test("long web addresses go, short ones stay", () => {
  assert.equal(humanFinal("Safari opened the search (https://www.google.com/search?q=the%20best%20shoes)."), "Safari opened the search.");
  assert.equal(humanFinal("See https://www.example.com/a/very/long/path/that/nobody/reads/aloud."), "See example.com.");
  assert.equal(humanFinal("It is at https://bbc.co.uk."), "It is at https://bbc.co.uk.");
});

test("a failure only a programmer could read says nothing; a plain one stays", () => {
  for (const t of ["HTTP 400", "TypeError: x is undefined", "connect ECONNREFUSED 127.0.0.1:18950", "open_app failed with code -1712", "Allow mark_screen in Claude's permissions and ask me again.", "JarvisHelper.app is missing"]) assert.equal(humanFinal(t, false), "", t);
  assert.equal(humanFinal("There is no folder called Trips.", false), "There is no folder called Trips.");
  assert.equal(isTechnical("The meeting is at 4."), false);
});
