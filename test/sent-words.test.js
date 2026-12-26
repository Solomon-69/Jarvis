// A sentence is sent once, also when a result of the recognizer is on its way at that moment (SentWords.swift), checked with swiftc.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const swift = process.platform === "darwin" && spawnSync("xcrun", ["swiftc", "--version"], { stdio: "ignore" }).status === 0;
const src = (f) => fileURLToPath(new URL(`../app/Sources/OpenSkydive/${f}.swift`, import.meta.url));

test("words that went out do not come a second time, and new ones are kept", { skip: !swift }, () => {
  const dir = mkdtempSync(join(tmpdir(), "osk-sent-"));
  writeFileSync(join(dir, "main.swift"), `let s = SentWords(), q = "How much money am I getting back?"
let before = s.stamp
print(s.new(in: q, stamp: before))
s.sent(q)
print("[" + s.new(in: q, stamp: before) + "]")
print("[" + s.new(in: q + " And when?", stamp: before) + "]")
print("[" + s.new(in: q, stamp: s.stamp) + "]")
print("[" + s.new(in: "Open the garden list", stamp: before) + "]")
`);
  const bin = join(dir, "t"), built = spawnSync("xcrun", ["swiftc", "-o", bin, src("SentWords"), src("SpokenRest"), join(dir, "main.swift")], { encoding: "utf8" });
  assert.equal(built.status, 0, built.stderr);
  assert.deepEqual(spawnSync(bin, { encoding: "utf8" }).stdout.trim().split("\n"), [
    "How much money am I getting back?",
    "[]", // on its way when the sentence went out
    "[And when?]",
    "[How much money am I getting back?]", // said again on purpose, later
    "[Open the garden list]",
  ]);
});
