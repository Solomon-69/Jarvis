import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { dirname, join } from "node:path";
import { compare, doubles, filesUnder } from "../src/agent/native-tools/folders.js";
import { runMacFiles } from "../src/agent/native-tools/mac-files.js";
import { forgetSubject } from "../src/agent/subject.js";

const make = (files) => { const d = mkdtempSync(join(tmpdir(), "osd-folders-")); for (const [n, [text, at]] of Object.entries(files)) { const p = join(d, n); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); utimesSync(p, at, at); } return d; };
const names = (d) => [...filesUnder(d).files.keys()].sort();

test("doubles are found by what is in the files, and moved, never deleted", () => {
  const d = make({ "a.txt": ["same", 200], "in/other name.txt": ["same", 100], "in/a.txt": ["same", 300], "b.txt": ["diff", 100], "empty 1": ["", 1], "empty 2": ["", 2], ".hidden": ["same", 1], "Letter.pages/a.txt": ["same", 1] });
  const look = doubles(d);
  assert.match(look.text, /^2 doubles among 6 files.*nothing moved/s); assert.match(look.text, /in\/other name\.txt = a\.txt = in\/a\.txt/); assert.match(look.text, /2 files without any content/); assert.match(look.text, /Not looked into: Letter\.pages/);
  assert.match(doubles(d, { to: "Doubles" }).text, /2 doubles moved into “Doubles”, the oldest of each kept/);
  assert.deepEqual(names(d), ["Doubles/a 2.txt", "Doubles/a.txt", "b.txt", "empty 1", "empty 2", "in/other name.txt"]);
  // "Keep the newest instead" starts from where the files lay at first.
  assert.match(doubles(d, { to: "Doubles", keep: "newest" }).text, /the newest of each kept/);
  assert.deepEqual(names(d), ["Doubles/a.txt", "Doubles/other name.txt", "b.txt", "empty 1", "empty 2", "in/a.txt"]);
  assert.throws(() => doubles(d, { to: "../out" })); assert.throws(() => doubles(d, { keep: "best" }));
  rmSync(d, { recursive: true });
});

test("two folders are compared by contents, and made the same with a safety copy", () => {
  const root = make({ "A/same.txt": ["1", 9], "A/sub/changed.txt": ["new", 500], "A/new/only.txt": ["n", 7], "B/same.txt": ["1", 99], "B/sub/changed.txt": ["old", 100], "B/gone/old.txt": ["o", 5] }), a = join(root, "A"), b = join(root, "B");
  const look = compare(a, b);
  assert.match(look.text, /^1 file is the same/); assert.match(look.text, /Only in A \(1\):\nnew\/only\.txt/); assert.match(look.text, /Only in B \(1\):\ngone\/old\.txt/); assert.match(look.text, /sub\/changed\.txt \(newer in A\)/);
  const done = compare(a, b, { same: true, today: new Date(2026, 11, 28) });
  assert.match(done.text, /“B” holds the same 3 files as “A” now/);
  assert.deepEqual(names(b), names(a)); assert.equal(existsSync(join(b, "gone")), false); assert.equal(readFileSync(join(b, "sub/changed.txt"), "utf8"), "new");
  assert.deepEqual(readdirSync(root).sort(), ["A", "B", "B before 2026-12-28"]);
  assert.equal(readFileSync(join(root, "B before 2026-12-28/sub/changed.txt"), "utf8"), "old"); assert.equal(readFileSync(join(root, "B before 2026-12-28/gone/old.txt"), "utf8"), "o");
  assert.match(compare(a, b).text, /^Both folders hold the same 3 files/); assert.throws(() => compare(root, a), /inside each other/);
  rmSync(root, { recursive: true });
});

test("a file is copied, and the answer is no error", { skip: process.platform !== "darwin" }, async () => {
  const d = mkdtempSync(join(homedir(), ".jarvis-unit-"));
  try {
    writeFileSync(join(d, "a.txt"), "x");
    assert.match((await runMacFiles({ do: "copy", path: join(d, "a.txt") })).text, /^ok: Made .*a copy\.txt\.$/);
    assert.match((await runMacFiles({ do: "doubles", path: d })).text, /^ok: .*1 double among 2 files/);
  } finally { rmSync(d, { recursive: true }); forgetSubject(); }
});
