// Which release number is newer (UpdateSource.swift), checked with swiftc.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const hasSwift = process.platform === "darwin" && spawnSync("swiftc", ["--version"], { stdio: "ignore" }).status === 0;

test("macOS: an update is offered only for a higher number", { skip: !hasSwift }, () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-update-")), bin = join(dir, "update-number");
  try {
    execFileSync("swiftc", ["-o", bin, join(root, "app/Sources/OpenSkydive/UpdateSource.swift"), join(root, "test/swift/update-number/main.swift")], { stdio: "pipe" });
    assert.equal(execFileSync(bin, { encoding: "utf8" }).trim(), "ok");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
