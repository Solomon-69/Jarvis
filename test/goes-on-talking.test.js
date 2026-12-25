// A conversation goes on without a fresh "Hey Jarvis" (src/agent/intent.js goesOnTalking).
import test from "node:test";
import assert from "node:assert/strict";
import { goesOnTalking, GOES_ON_MS } from "../src/agent/intent.js";

test("words said soon after the last ones go on with them; later, or about other people, they do not", () => {
  assert.equal(goesOnTalking("the blue one not the red one", { sinceLast: 3000 }), true);
  assert.equal(goesOnTalking("the blue one not the red one", { sinceLast: GOES_ON_MS + 1 }), false);
  assert.equal(goesOnTalking("she said she would be late again", { sinceLast: 3000 }), false);
  assert.equal(goesOnTalking("the blue one not the red one"), false);
});
