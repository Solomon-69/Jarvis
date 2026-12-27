// "Jarvis, can you?" and a breath: only the beginning of a request (src/agent/intent.js onlyBegun).
import test from "node:test";
import assert from "node:assert/strict";
import { onlyBegun } from "../src/agent/intent.js";

test("a beginning and nothing more", () => {
  for (const t of ["can you?", "Can you", "Jarvis, can you?", "Hey Jarvis, could you please", "I want you to", "I'd like to", "I need you to", "Okay, so can you", "could you open the", "can you show me the", "would you just", "And put at the very end.", "Add to the top", "Write at the bottom of the page", "and then put under the title"]) assert.ok(onlyBegun(t), t);
});
test("a request, a question or an answer is not left out", () => {
  for (const t of ["can you open Safari", "can you play?", "can you hear me?", "can you do that?", "can you stop", "please", "no", "wait", "stop", "yes please", "I want the garden tab gone", "I want it", "I need a taxi", "could you help me", "can you see this", "Paste at the end", "Put it at the very end", "Add a line at the end", "Go to the top", "Write my name at the top", "Add to the top line the date", "undo", ""]) assert.ok(!onlyBegun(t), t);
});
