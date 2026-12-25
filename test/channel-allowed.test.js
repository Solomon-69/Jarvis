// A tool the deciding session is offered but not allowed makes it ask for a permission nobody can give (it runs out of sight).
import test from "node:test";
import assert from "node:assert/strict";
import { CHANNEL_TOOLS } from "../src/agent/channel.js";
import { ALLOWED, SERVER } from "../src/channel/launch.js";

test("every tool offered is allowed, except the one that sends the screen to other agents", () => {
  const refused = CHANNEL_TOOLS.map((t) => t.name).filter((n) => !ALLOWED.includes(`mcp__${SERVER}__${n}`));
  assert.deepEqual(refused, ["forward_points"]);
});
