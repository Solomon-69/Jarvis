import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("a question about the weather opens no page of results", () => {
  const rule = /\/\^\(\?:([^)]*)\) the weather/.exec(readFileSync(new URL("../src/agent/live/sites.js", import.meta.url), "utf8"))[1].split("|");
  assert.deepEqual(rule, ["show me", "look up"]);
});
