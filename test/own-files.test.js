// A letter Jarvis wrote is written again when something in it changes; a file of the user's, or one they changed since, is not.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isOwnNote, rememberNote } from "../src/rules/own-files.js";
import { judgeType } from "../src/rules/judge.js";
import { runTextEdit } from "../src/agent/native-tools/iwork.js";

test("its own unchanged file may be written again, anybody else's not without being asked", async () => {
  const home = mkdtempSync(join(tmpdir(), "own-")), file = join(home, "Desktop", "letter.txt"), write = (text) => runTextEdit({ action: "write_document", text, save_path: "~/Desktop/letter.txt" }, { home, run: async () => "" });
  try {
    mkdirSync(join(home, "Desktop"));
    writeFileSync(file, "the user's own words");
    await assert.rejects(async () => { const r = await write("mine"); if (/error|refus/i.test(r.text)) throw new Error(r.text); }, /./);
    assert.equal(readFileSync(file, "utf8"), "the user's own words");
    rmSync(file);
    assert.match((await write("ends in January")).text, /saved/);
    assert.match((await write("ends in February")).text, /now holds the new text/);
    assert.equal(readFileSync(file, "utf8"), "ends in February");
    writeFileSync(file, "ends in February, and a line of the user's");
    await assert.rejects(async () => { const r = await write("ends in March"); if (/error|refus/i.test(r.text)) throw new Error(r.text); }, /./);
    assert.match(readFileSync(file, "utf8"), /a line of the user's/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("a note Jarvis made may be put right; the user's own notes are not typed into unasked", () => {
  const said = ["End at Piazza Navona instead."], open = (starts) => judgeType("4. Piazza Navona", { bundle_id: "com.apple.Notes", role: "AXTextArea", starts }, said, "Notes");
  const mine = "Jarvis Test Rome\n1. Colosseum\n2. Trevi Fountain\n3. Pantheon";
  assert.equal(open(mine).rule, "note");
  rememberNote(mine);
  assert.equal(open(mine), null);
  assert.equal(open("Jarvis Test Rome\n1. Colosseum, two o'clock\n2. Trevi"), null, "after a change further down");
  assert.equal(open("Jarvis Test Rome and Naples\nmine").rule, "note", "another note that only begins the same");
  assert.equal(isOwnNote(mine, Date.now() + 3 * 3600_000), false, "not for ever");
  rememberNote("Shopping\nmilk, bread, apples");
  assert.equal(open("Shopping\neggs, flour").rule, "note", "the user's own note of the same name");
  rememberNote("Ideas");
  assert.equal(open("Ideas\na boat").rule, "note");
});
