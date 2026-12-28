import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runMore } from "../src/agent/native-tools/files-more.js";

const mac = { skip: process.platform !== "darwin" };
function garden() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))), dir = join(home, "Archives"), make = join(home, "make");
  mkdirSync(dir);
  for (const [name, files] of [["Roses", ["guide.txt", "more/pump.txt", "note.md"]], ["Ponds", ["guide.txt"]], ["Trees", ["guide.txt", "x.txt"]]]) {
    const at = join(make, name); mkdirSync(join(at, "more"), { recursive: true });
    for (const f of files) writeFileSync(join(at, f), `${name} ${f} `.repeat(400));
    if (name === "Ponds") symlinkSync("/etc/hosts", join(at, "out.txt"));
    execFileSync("/usr/bin/bsdtar", ["-a", "-cf", join(dir, `${name}.zip`), "-C", make, name]);
  }
  truncateSync(join(dir, "Trees.zip"), 120);
  return { home, dir };
}

test("a folder of archives: only what is wanted comes out, all together, and a broken one is named", mac, async () => {
  const { home, dir } = garden(), r = (await runMore("unzip", { path: "~/Archives", names: ["*.txt"], to: "~/All texts" }, { home })).text;
  assert.match(r, /^ok: 2 of 3 archives unpacked, 3 files are now in ~\/All texts/); assert.match(r, /DAMAGED[^\n]*\nTrees\.zip: the file is cut off/);
  assert.deepEqual(readdirSync(join(home, "All texts")).sort(), ["guide (Roses).txt", "guide.txt", "pump.txt"], "same names both stay, a link that points outside does not come along");
  assert.deepEqual(readdirSync(dir).sort(), ["Ponds.zip", "Roses.zip", "Trees.zip"], "the archives stay and nothing is left beside them");
});

test("one archive is unpacked beside itself, a second time next to the first, never over it", mac, async () => {
  const { home, dir } = garden();
  assert.match((await runMore("unzip", { path: "~/Archives/Roses.zip" }, { home })).text, /^ok: 1 of 1/); assert.ok(existsSync(join(dir, "Roses/more/pump.txt")));
  writeFileSync(join(dir, "Roses/note.md"), "mine"); await runMore("unzip", { path: "~/Archives/Roses.zip" }, { home });
  assert.equal(readFileSync(join(dir, "Roses/note.md"), "utf8"), "mine"); assert.ok(existsSync(join(dir, "Roses (unpacked)/note.md")));
  assert.match((await runMore("unzip", { path: "~/Archives/Trees.zip" }, { home })).text, /^error: nothing could be unpacked/); assert.match((await runMore("unzip", { path: "/etc" }, { home })).text, /^error/);
});

test("a file is moved by its own path, and files out of folders below by the way there", mac, async () => {
  const { home, dir } = garden(); await runMore("unzip", { path: "~/Archives" }, { home });
  assert.match((await runMore("move", { path: "~/Archives/Roses/note.md", to: "~/Kept" }, { home })).text, /^ok: moved 1/);
  assert.match((await runMore("move", { path: "~/Archives", names: ["Roses/more/pump.txt", "Ponds/guide.txt"], to: "~/Kept" }, { home })).text, /^ok: moved 2/);
  assert.match((await runMore("move", { path: "~/Archives", names: ["Roses/guide.txt"], to: "~/Kept" }, { home })).text, /^error: already in/);
  assert.match((await runMore("move", { path: "~/Archives", names: ["../make/Roses/guide.txt"], to: "~/Kept" }, { home })).text, /^error/);
  assert.deepEqual(readdirSync(join(home, "Kept")).sort(), ["guide.txt", "note.md", "pump.txt"]); assert.ok(existsSync(join(dir, "Roses/guide.txt")));
});
