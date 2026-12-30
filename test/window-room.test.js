// Jarvis's own windows never go past the bar at the top, the Dock or the sides (Solomon, 30 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("Settings, What's New and Welcome fit on small and large screens", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "room-"));
  try {
    writeFileSync(join(dir, "main.swift"), `import CoreGraphics
for free in [CGRect(x: 0, y: 90, width: 1470, height: 833), CGRect(x: 0, y: 70, width: 1280, height: 705), CGRect(x: 0, y: 70, width: 1024, height: 545), CGRect(x: -1920, y: 0, width: 1920, height: 1055)] {
  for size in [CGSize(width: 1060, height: 624), CGSize(width: 640, height: 600), CGSize(width: 680, height: 760)] {
    let w = WindowRoom.frame(size, free: free), roomy = size.width <= free.width - 16 && size.height <= free.height - 16
    print(free.insetBy(dx: 7.9, dy: 7.9).contains(w) && (!roomy || w.size == size) && abs(w.width / w.height - size.width / size.height) < 0.01)
  } }`);
    execFileSync("xcrun", ["swiftc", join(dir, "main.swift"), at("../app/Sources/OpenSkydive/WindowRoom.swift"), "-o", join(dir, "t")], { stdio: "pipe" });
    assert.deepEqual([...new Set(execFileSync(join(dir, "t")).toString().trim().split("\n"))], ["true"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("every window of the app is made in that room", () => {
  const s = readFileSync(at("../app/Sources/OpenSkydive/AppDelegate.swift"), "utf8");
  assert.match(s, /WindowRoom\.frame\(size, free: free\)/); assert.doesNotMatch(s, /\.center\(\)/);
});
