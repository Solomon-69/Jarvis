// Which release number is newer (UpdateSource.swift), checked with swiftc.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const hasSwift = process.platform === "darwin" && spawnSync("swiftc", ["--version"], { stdio: "ignore" }).status === 0;

test("macOS: an update is offered only for a higher number", { skip: !hasSwift }, () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-update-")), bin = join(dir, "update-number");
  try {
    execFileSync("swiftc", ["-o", bin, join(root, "app/Sources/OpenSkydive/UpdateSource.swift"), join(root, "app/Sources/OpenSkydive/News.swift"), join(root, "test/swift/update-number/main.swift")], { stdio: "pipe" });
    assert.equal(execFileSync(bin, { encoding: "utf8" }).trim(), "ok");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the version has two parts, the second from 0 to 9", { skip: process.platform !== "darwin" }, () => {
  const file = join(root, "tools/version.sh"), own = execFileSync("zsh", [file], { encoding: "utf8" });
  assert.match(own, /^[1-9]\d?\.\d \d+\n$/);
  const dir = mkdtempSync(join(tmpdir(), "osd-version-"));
  try {
    for (const [v, fits] of [["1.9", true], ["2.0", true], ["1.10", false], ["1.0.5", false]]) {
      writeFileSync(join(dir, "version.sh"), readFileSync(file, "utf8").replace(/^VERSION=.*$/m, `VERSION=${v}`));
      assert.equal(spawnSync("zsh", [join(dir, "version.sh")], { stdio: "ignore" }).status === 0, fits, v);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
