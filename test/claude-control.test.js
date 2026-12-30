// Claude has the Mac from its first call until it says so or has been quiet for a while (src/claude-control.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ClaudeControl, hasColour, isClaude } from "../src/claude-control.js";
import { fromClaude, underClaude } from "../src/claude-caller.js";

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
  await c.during("openclaw", "act", async () => {});
  await c.during("claude-code", "release", async () => {});
  assert.deepEqual(told, []);
  await c.during("claude-code", "act", async () => {});
  await c.during("claude-code", "release", async () => {});
  assert.deepEqual(told, [true, false]);
  await assert.rejects(c.during("claude-ai", "act", async () => { throw new Error("no"); }));
  await wait(60);
  assert.deepEqual(told, [true, false, true, false]);
});

test("a task Claude started keeps it on until that task is over, without any call", async () => {
  const told = [], c = new ClaudeControl((e) => told.push(e.on), { quietMs: 10 });
  c.task("a"); c.task("a");
  await c.during("claude-code", "observe", async () => {});
  await wait(40);
  assert.equal(c.on, true, "the quiet does not end a task");
  c.over("another");
  assert.equal(c.on, true);
  c.over("a");
  assert.deepEqual([c.on, told.at(-1)], [false, false]);
});

test("a script under Claude Code is Claude's; Jarvis's own hidden Claude, the app and others are not", async () => {
  const table = "  1 0 /sbin/launchd\n 10 1 /Applications/Claude.app/Contents/MacOS/Claude\n 11 10 /Users/a/.local/bin/claude\n 12 11 /bin/zsh\n 13 12 node\n 20 1 node\n 21 20 claude\n 22 21 node\n 30 1 /bin/zsh\n 31 30 codex\n";
  assert.equal(underClaude(13, table, 20), true);
  assert.equal(underClaude(22, table, 20), false, "started by the service itself");
  assert.equal(underClaude(31, table, 20), false);
  const run = async (cmd) => (cmd.endsWith("lsof") ? "p20\np13\n" : table), from = (headers) => fromClaude({ headers, socket: { remotePort: 5 } }, { run, own: 20 });
  assert.equal(await from({ "x-jarvis-client": "claude-code" }), true);
  assert.equal(await from({ "x-jarvis-client": "codex" }), false);
  assert.equal(await from({ "user-agent": "OpenSkydive/2.3 CFNetwork/3" }), false);
  if (process.platform === "darwin") assert.equal(await from({ "user-agent": "node" }), true);
});

test("Codex has the Mac the same way, and the app is told who it is, for its colour (30 Dec 2026)", async () => {
  assert.deepEqual(["codex-mcp-client", "claude-code", "openclaw", null].map(hasColour), [true, true, false, false]);
  const told = [], c = new ClaudeControl((e) => told.push([e.on, e.client]), { quietMs: 20 });
  await c.during("codex-mcp-client", "act", async () => {});
  await wait(40);
  assert.deepEqual(told, [[true, "codex-mcp-client"], [false, undefined]]);
});

test("a program that closes its connection gives the Mac back at once, but only its own turn", async () => {
  const told = [], c = new ClaudeControl((e) => told.push(e.on), { quietMs: 5000 });
  await c.during("codex-mcp-client", "act", async () => { c.signedOff("codex-mcp-client"); });
  c.signedOff("claude-code"); assert.deepEqual(told, [true]);
  c.signedOff("codex-mcp-client"); assert.deepEqual(told, [true, false]);
});
