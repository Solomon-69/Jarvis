// The orb finds a free place on any screen (app/Sources/OpenSkydive/OrbRoom.swift).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const at = (f) => fileURLToPath(new URL(f, import.meta.url));
const noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("the orb takes the corner when it is free, else the nearest free place, and stays there", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "orb-room-"));
  try {
    const exe = path.join(dir, "checks");
    execFileSync("xcrun", ["swiftc", "-O", "-parse-as-library", at("../app/Sources/OpenSkydive/OrbRoom.swift"), at("fixtures/orb-room-checks.swift"), "-o", exe], { stdio: "pipe" });
    const r = spawnSync(exe, { encoding: "utf8" });
    assert.match(r.stdout, /all checks passed/, r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
