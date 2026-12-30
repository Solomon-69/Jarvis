// The pointer between two places, after Skydive's (PointerDrop): drop, dot, arrow, and never slower than before.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(`../app/Sources/OpenSkydive/${p}`, import.meta.url)), noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("a thin drop on the way, a dot on arrival, then the arrow; a short way keeps the arrow", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "drop-"));
  try {
    writeFileSync(join(dir, "main.swift"), `import CoreGraphics
let p = PointerPath(from: .zero, to: CGPoint(x: 900, y: 0)); var d = PointerDrop(); d.begin(p); let L = p.length
func long(_ t: Double) -> CGFloat { d.outline(t).map { hypot($0.head.x - $0.tail.x, $0.head.y - $0.tail.y) } ?? -1 }
print("way", L <= 0.1, d.head(L) == p.to || hypot(d.head(L).x - 900, d.head(L).y) < 0.01, abs(d.head(L / 2).y) > 5, abs(d.head(L / 2).y) <= 36)
print("drop", long(L / 2) > 60, long(L / 2) <= 130.01, d.arrow(L / 2) == 0)
print("dot", long(L + 0.06) < 1, d.arrow(L + 0.06) == 0)
print("arrow", d.arrow(L + 0.23) == 1, d.outline(L + 0.23) == nil, d.arrow(L + 0.19) > 0.8)
print("ring", d.ring(L / 2) == nil, d.ring(L + 0.01)!.strength > 0.9, d.ring(L + 0.25)!.radius > 20, d.ring(L + 0.31) == nil, d.isStill(L + 0.31))
var s = PointerDrop(); s.begin(PointerPath(from: .zero, to: CGPoint(x: 30, y: 0))); print("short", s.arrow(0.02) == 1, s.outline(0.02) == nil)
let b = PointerDrop.shape(head: CGPoint(x: 100, y: 0), tail: .zero).boundingBox; print("shape", b.width > 100, b.height < 11, b.minX > -0.1)`);
    execFileSync("xcrun", ["swiftc", join(dir, "main.swift"), at("PointerDrop.swift"), at("PointerPath.swift"), "-o", join(dir, "t")], { stdio: "pipe" });
    const out = execFileSync(join(dir, "t")).toString().trim(); assert.doesNotMatch(out, /false/, out); assert.equal(out.split("\n").length, 7);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
