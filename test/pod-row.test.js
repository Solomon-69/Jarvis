// Which of the four buttons under the orb the pointer is on (PodRow.swift).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const at = (f) => fileURLToPath(new URL(f, import.meta.url));
const noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("the light stands behind the button under the pointer, in every size", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "pod-row-"));
  try {
    const exe = path.join(dir, "checks");
    execFileSync("xcrun", ["swiftc", "-parse-as-library", at("../app/Sources/OpenSkydive/PodRow.swift"), at("fixtures/pod-row-checks.swift"), "-o", exe], { stdio: "pipe" });
    assert.match(spawnSync(exe, { encoding: "utf8" }).stdout, /all checks passed/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
