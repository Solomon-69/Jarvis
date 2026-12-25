// A tool the deciding session sees but may not use makes it ask for a permission nobody can give (it runs out of sight).
import test from "node:test";
import assert from "node:assert/strict";
import { CHANNEL_TOOLS } from "../src/agent/channel.js";
import { ALLOWED, HIDDEN, SERVER } from "../src/channel/launch.js";

test("every tool is either allowed or out of the session's sight, never both", () => {
  const names = CHANNEL_TOOLS.map((t) => `mcp__${SERVER}__${t.name}`);
  assert.deepEqual(names.filter((n) => !ALLOWED.includes(n) && !HIDDEN.includes(n)), []);
  assert.deepEqual(ALLOWED.filter((n) => HIDDEN.includes(n)), []);
});
