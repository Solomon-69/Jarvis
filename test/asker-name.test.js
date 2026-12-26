// The app that a question of macOS names (AskerName.swift), checked with swiftc.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const hasSwift = process.platform === "darwin" && spawnSync("swiftc", ["--version"], { stdio: "ignore" }).status === 0;

test("macOS: AskerName.swift reads the app out of the box's words", { skip: !hasSwift }, () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-asker-")), bin = join(dir, "asker-name");
  try {
    execFileSync("swiftc", ["-o", bin, join(root, "native/Sources/OSDNative/AskerName.swift"), join(root, "test/swift/asker-name/main.swift")], { stdio: "pipe" });
    assert.equal(execFileSync(bin, { encoding: "utf8" }).trim(), "ok");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
