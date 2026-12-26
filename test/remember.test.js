// A wish kept for good reaches the next task; it can be replaced and dropped; secrets are not kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.OPENSKYDIVE_REMEMBER_FILE = join(mkdtempSync(join(tmpdir(), "remember-")), "r.json");
const { remembered, rememberedNote, runRemember } = await import("../src/agent/native-tools/remember.js");
const { withContext } = await import("../src/agent/thread.js");

test("kept, given to the next task, replaced and forgotten", async () => {
  assert.equal(rememberedNote(), "");
  await runRemember({ add: "Use Apple Mail for email" });
  assert.match(withContext("Write to Tom", null), /keep to: Use Apple Mail for email\]/);
  await runRemember({ add: "Use Gmail for email", forget: "Apple Mail" });
  assert.deepEqual(remembered(), ["Use Gmail for email"]);
  await runRemember({ forget: "gmail" });
  assert.deepEqual(remembered(), []);
  assert.match((await runRemember({ forget: "gmail" })).text, /^error/);
});

test("no secrets", async () => {
  assert.match((await runRemember({ add: "My password: hunter2" })).text, /^error/);
  assert.deepEqual(remembered(), []);
});
