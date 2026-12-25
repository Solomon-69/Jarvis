// The pointer goes straight from one thing to the next and rests there (app/Sources/OpenSkydive/PointerPath.swift).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const at = (f) => fileURLToPath(new URL(f, import.meta.url));
const noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("the pointer goes straight to the next thing, and a step without a place moves nothing", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "pointer-path-"));
  try {
    const exe = path.join(dir, "checks");
    execFileSync("xcrun", ["swiftc", "-parse-as-library", at("../app/Sources/OpenSkydive/PointerPath.swift"), at("fixtures/pointer-path-checks.swift"), "-o", exe], { stdio: "pipe" });
    const r = spawnSync(exe, { encoding: "utf8" });
    assert.match(r.stdout, /all checks passed/, r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
