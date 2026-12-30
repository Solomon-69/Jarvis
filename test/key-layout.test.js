// Shortcuts go to the key that types the letter on the keyboard the person chose: cmd+a sent by its English place quit apps on a French one.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("letters follow the chosen keyboard, and text with letters missing is not complete", { skip: process.platform !== "darwin" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "key-layout-")), support = "native/Sources/OSDNativeSupport/";
  try {
    const bin = join(dir, "checks"), main = join(dir, "main.swift");
    execFileSync("cp", ["test/fixtures/key-layout-checks.swift", main]);
    execFileSync("swiftc", [`${support}KeyLayout.swift`, `${support}PartialLanding.swift`, main, "-o", bin], { stdio: ["ignore", "ignore", "pipe"] });
    const r = JSON.parse(execFileSync(bin, { encoding: "utf8" }));
    assert.deepEqual({ ...r }, { wrong: [], refused: true, kept: 1, ukA: 0, frA: 12, frQ: 0, frW: 6, frZ: 13, deZ: 16, frDigitNeedsShift: true, lostLettersAreComplete: false });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
