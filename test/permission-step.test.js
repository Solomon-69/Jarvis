// Which step of allowing Jarvis the panel names, from the window System Settings has in front (app/Sources/OpenSkydive/PermissionStep.swift).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const at = (f) => fileURLToPath(new URL(f, import.meta.url));
const noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("the panel under System Settings follows each step", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "permission-step-"));
  try {
    const exe = path.join(dir, "checks");
    execFileSync("xcrun", ["swiftc", "-parse-as-library", at("../app/Sources/OpenSkydive/PermissionStep.swift"), at("fixtures/permission-step-checks.swift"), "-o", exe], { stdio: "pipe" });
    const r = spawnSync(exe, { encoding: "utf8" });
    assert.match(r.stdout, /all checks passed/, r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
