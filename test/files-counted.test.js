// "How many files are in my Downloads?" counted the folders too (94 for 87 files and 7 folders, 1 January 2027).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saidFolders } from "../src/rules/said-folders.js";
import { runFiles } from "../src/agent/native-tools/files.js";

test("files and folders are counted apart; an app is one file, a dead link stops nothing", async () => {
  const d = mkdtempSync(join(tmpdir(), "counted-"));
  try {
    for (const f of ["a.txt", "b.jpg", ".hidden"]) writeFileSync(join(d, f), "x");
    for (const f of ["Trip", "Maps.app"]) mkdirSync(join(d, f));
    symlinkSync(join(d, "gone"), join(d, "link"));
    const { text } = await runFiles({ action: "list", path: d }, { home: tmpdir() });
    assert.match(text, /\(4 files and 1 folder; folders end in \/\)/); assert.match(text, /^Trip\/$/m); assert.match(text, /^Maps\.app$/m);
    rmSync(join(d, "Trip"), { recursive: true });
    assert.match((await runFiles({ action: "list", path: d }, { home: tmpdir() })).text, /\(4 files\):/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("a folder that is named goes along with its files and folders counted apart", () => {
  const home = mkdtempSync(join(tmpdir(), "counted-"));
  try {
    mkdirSync(join(home, "Documents/Lake trip/Photos"), { recursive: true }); for (const f of ["a.txt", "b.txt"]) writeFileSync(join(home, "Documents/Lake trip", f), "x");
    const [f] = saidFolders("How many files are in the folder lake trip?", { home });
    assert.equal(f.counted, "2 files and 1 folder"); assert.ok(f.holds.includes("Photos/"));
  } finally { rmSync(home, { recursive: true, force: true }); }
});
