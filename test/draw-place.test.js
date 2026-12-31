// The drawing board's window lies wholly below the bar at the top and above the Dock, on every screen (Solomon, 30 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("the window fills the free part of the screen without a gap, and the picture stays inside it", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "place-"));
  try {
    writeFileSync(join(dir, "main.swift"), `import CoreGraphics
let screens = [CGRect(x: 0, y: 90, width: 1470, height: 833), CGRect(x: 0, y: 70, width: 1024, height: 605), CGRect(x: -1920, y: 0, width: 1920, height: 1055)]
for free in screens { for side in [nil, "left", "right", "full"] as [String?] {
  for wish in [nil, CGRect(x: -50, y: -50, width: 4000, height: 4000), CGRect(x: free.maxX - 100, y: free.maxY - 100, width: 600, height: 500)] as [CGRect?] {
    let w = Place.window(side, free: free, wished: wish), r = Place.room(w.size, side)
    let c = Place.corner(r, in: w.size, side), flush = wish != nil || (w.minY == free.minY && w.maxY == free.maxY && (side == "right" || w.minX == free.minX) && (side == "left" || w.maxX == free.maxX)), inside = free.contains(w) && flush
    print(inside && c.x >= 25 && c.y >= 39 && c.y + r.height <= w.height - 25 && r.width > 200)
  } } }`);
    execFileSync("xcrun", ["swiftc", join(dir, "main.swift"), at("../draw/Sources/JarvisDraw/Place.swift"), "-o", join(dir, "t")], { stdio: "pipe" });
    assert.deepEqual([...new Set(execFileSync(join(dir, "t")).toString().trim().split("\n"))], ["true"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
