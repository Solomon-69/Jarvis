// A task outlives the session that works on it (src/agent/resume.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lookAfter, resume } from "../src/agent/resume.js";

function set({ alive } = {}) {
  const sent = [], run = { instruction: "make a heart", said: ["make a heart", "make it pink"], stats: { started: Date.now() - 65_000 }, did: [{ app: "Safari", steps: [{ click: "Pen" }, { click: "Black" }] }], arms: 0, arm() { this.arms++; }, inbox: ["make it pink"], takeInbox() { return this.inbox.splice(0).join("\n"); } };
  const channel = { rt: { log() {} }, attached: () => ({ alive }), cutOff: async () => "Already carried out from the lost answer: [3]", sendTask: async (r, fresh) => { sent.push([r.again, fresh]); return true; } };
  return { run, channel, sent };
}

test("a new session is told the goal, the change, the steps done and what the lost answer did", async () => {
  const { run, channel, sent } = set();
  assert.equal(await resume(channel, run, "a new session"), true);
  for (const has of ["take over", "“make a heart” Then: “make it pink”", 'Safari: {"click":"Black"}', "lost answer: [3]"]) assert.ok(sent[0][0].includes(has), has);
  assert.deepEqual([sent[0][1], run.inbox.length, run.arms], [false, 0, 1]);
});

test("without a step in between it is tried three times, with one it counts anew", async () => {
  const { run, channel, sent } = set();
  for (let i = 0; i < 3; i++) assert.equal(await resume(channel, run, "x"), true);
  assert.equal(await resume(channel, run, "x"), false);
  run.did.push({ app: "Safari", steps: [{ click: "Pink" }] });
  assert.equal(await resume(channel, run, "x"), true);
  assert.equal(sent.length, 4);
});

test("an agent at work is left alone, one that stopped gets the task again, one without signs of life the long wait", async () => {
  let s = set({ alive: () => true }); assert.equal(await lookAfter(s.channel, s.run, 20_000), true); assert.equal(s.sent.length, 0);
  s = set({ alive: () => false }); assert.equal(await lookAfter(s.channel, s.run, 20_000), true); assert.equal(s.sent.length, 1);
  s = set(); assert.equal(await lookAfter(s.channel, s.run, 20_000), true); assert.equal(await lookAfter(s.channel, s.run, 180_000), false); assert.equal(s.sent.length, 0);
});
