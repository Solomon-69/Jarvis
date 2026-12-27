import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryBlock, userWords } from "../src/agent/carry.js";

const said = (t, kind = "instruction") => ({ role: "user", content: `(a long note about the screen)\n${t}`, meta: { kind, said: t } });
const work = (n) => Array.from({ length: n }, (_, i) => ({ role: "assistant", content: `Step ${i} of a long piece of work, with many words about what was done and seen on the screen.`, meta: { kind: "calls" } }));
const thread = (log) => ({ id: "t1", log, observations: "", currentTask: "", observedUntil: 0 });

test("another session that goes on with a conversation is told all the user said, also the first sentence", () => {
  const log = [said("I promised to show my evening class how I make bread. Make five slides."), ...work(400), said("Move the history to the very end.", "steer"), ...work(3), said("Who's the talk for?")];
  const block = memoryBlock(thread(log), log.length);
  assert.match(block, /<what-the-user-said>\n1\. I promised to show my evening class how I make bread/);
  assert.match(block, /2\. Move the history to the very end\.\n3\. Who's the talk for\?/);
  assert.doesNotMatch(block.split("</what-the-user-said>")[0], /a long note about the screen/);
});

test("in a very long conversation the first request and the newest ones stay", () => {
  const log = Array.from({ length: 40 }, (_, i) => said(`Request number ${i + 1}: ${"word ".repeat(80)}`)), l = userWords(log);
  assert.match(l[0], /^1\. Request number 1:/);
  assert.match(l.at(-1), /^40\. Request number 40:/);
  assert.ok(l.join("").length < 6600);
});
