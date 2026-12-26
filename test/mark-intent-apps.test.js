// The apps' marking rules (MarkIntent.swift) against the sentences and sessions src/point/invoke.js
// passes (test/fixtures/mark-intent.json), checked with swiftc.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = join(root, "test", "fixtures", "mark-intent.json");
const has = (cmd, args) => spawnSync(cmd, args, { stdio: "ignore" }).status === 0;

test("macOS: MarkIntent.swift passes the shared sentences and sessions", { skip: process.platform !== "darwin" || !has("swiftc", ["--version"]) }, () => {
  const bin = join(mkdtempSync(join(tmpdir(), "osd-mark-")), "mark-intent");
  execFileSync("swiftc", ["-o", bin, join(root, "app/Sources/OpenSkydive/MarkIntent.swift"), join(root, "test/swift/mark-intent/main.swift")], { stdio: "pipe" });
  assert.equal(execFileSync(bin, [fixture], { encoding: "utf8" }).trim(), "ok");
});
