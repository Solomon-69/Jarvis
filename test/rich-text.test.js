// Words saved under a name that ends in .rtf or .docx make a file that can be opened (src/agent/native-tools/rich-text.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exec } from "../src/agent/native-tools/sh.js";
import { isRich, textIn, writeText } from "../src/agent/native-tools/rich-text.js";

const mac = { skip: process.platform !== "darwin" }, TEXT = "Dear Félix,\n\nThank you for the book about whales — 20 €.\n\nTheo";
test("a page of words is a real .rtf or .docx, accents and all, and a .txt stays plain", mac, async () => {
  const dir = mkdtempSync(join(tmpdir(), "rich-"));
  for (const [name, starts] of [["a.rtf", "{\\rtf1"], ["b.docx", "PK"], ["c.txt", "Dear"]]) {
    const f = join(dir, name); await writeText(f, TEXT, exec);
    assert.ok(readFileSync(f, "latin1").startsWith(starts), name); assert.equal((await textIn(f, exec)).trim(), TEXT, name);
  }
  assert.ok(isRich("X.RTF")); assert.ok(!isRich("x.md")); assert.equal(await textIn(join(dir, "none.rtf"), exec), null);
});
