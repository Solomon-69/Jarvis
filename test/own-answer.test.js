// Questions with no AI connected (src/agent/own-answer.js).
import test from "node:test";
import assert from "node:assert/strict";
import { NEEDS_AI, ownAnswerPlan, plainQuestion, runOwnAnswer } from "../src/agent/own-answer.js";

test("only a plain question goes to the small model: nothing about now, this Mac or a task", () => {
  for (const s of ["What is the capital of Australia?", "who wrote Hamlet", "translate good morning into French", "why is the sky blue"]) assert.ok(plainQuestion(s), s);
  for (const s of ["what's the weather in Paris", "what is on this page", "what's in my calendar", "book a flight", "open Notes and write a poem"]) assert.ok(!plainQuestion(s), s);
});

test("its answer says where it comes from, and what it does not know is said plainly", { skip: process.platform !== "darwin" }, async () => {
  const rt = (r) => ({ executor: { op: async () => r } }), plan = ownAnswerPlan("what is the capital of Australia", rt({}));
  const said = async (r) => plan.check([(await runOwnAnswer(plan.rounds[0][0].args, { rt: rt(r) })).text]).text;
  assert.match(await said({ text: "Canberra." }), /^Canberra\. \(Answered by this Mac/); assert.equal(await said({ unknown: true }), `NOT DONE: ${NEEDS_AI}`); assert.equal(await said({ missing: "off" }), `NOT DONE: ${NEEDS_AI}`);
  assert.equal(ownAnswerPlan("sort my desktop", rt({})), null);
});
