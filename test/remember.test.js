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

test("a damaged file loses nothing: the copy is read, and the next wish joins the others", async () => {
  const { writeFileSync } = await import("node:fs");
  const { setRemembered, MOST } = await import("../src/agent/native-tools/remember.js");
  assert.deepEqual(setRemembered(["One", " Two ", "One", ""]).rules, ["One", "Two"]);
  writeFileSync(process.env.OPENSKYDIVE_REMEMBER_FILE, '["One", "Tw');
  assert.deepEqual(remembered(), ["One", "Two"]);
  await runRemember({ add: "Three" });
  assert.deepEqual(remembered(), ["One", "Two", "Three"]);
  setRemembered(Array.from({ length: MOST }, (_, i) => `Rule ${i}`));
  assert.match((await runRemember({ add: "One too many" })).text, /^error: there is room/);
  assert.equal(remembered().length, MOST, "none was dropped for it in silence");
  assert.match(setRemembered(["My password: hunter2"]).error, /passwords/);
  setRemembered([]);
});
