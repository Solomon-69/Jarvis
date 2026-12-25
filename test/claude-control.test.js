// Claude has the Mac from its first call until it says so or has been quiet for a while (src/claude-control.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ClaudeControl, isClaude } from "../src/claude-control.js";

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

test("Claude Code and the Claude app count as Claude, other agents do not", () => {
  for (const c of ["claude-code", "claude-ai", "Claude Code", "claude"]) assert.equal(isClaude(c), true, c);
  for (const c of ["codex", "openclaw", "unknown", null, "claudette", "claude-code-channel"]) assert.equal(isClaude(c), false, String(c));
});

test("on from the first call, through the thinking between calls, off after the quiet", async () => {
  const told = [], c = new ClaudeControl((e) => told.push(e.on), { quietMs: 40 });
  assert.equal(await c.during("claude-code", "act", async () => { assert.equal(c.on, true); return 7; }), 7);
  await wait(15);
  assert.equal(c.on, true);
  await c.during("claude-code", "observe", () => wait(60));
  assert.equal(c.on, true, "a long call keeps it");
  await wait(70);
  assert.deepEqual(told, [true, true, false]);
});

test("release ends it at once, a failed call still ends, and other agents never begin it", async () => {
  const told = [], c = new ClaudeControl((e) => told.push(e.on), { quietMs: 30 });
  await c.during("codex", "act", async () => {});
  await c.during("claude-code", "release", async () => {});
  assert.deepEqual(told, []);
  await c.during("claude-code", "act", async () => {});
  await c.during("claude-code", "release", async () => {});
  assert.deepEqual(told, [true, false]);
  await assert.rejects(c.during("claude-ai", "act", async () => { throw new Error("no"); }));
  await wait(60);
  assert.deepEqual(told, [true, false, true, false]);
});
