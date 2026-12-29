// The agent's own pointer on its way (PointerStretch): long and thin under way, its own shape again soon after.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("the pointer stretches along its way and settles", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "stretch-"));
  try {
    writeFileSync(join(dir, "main.swift"), `import CoreGraphics
var s = PointerStretch(); s.begin(from: .zero, to: CGPoint(x: 800, y: 0), length: 0.1)
s.move(0); let a = s.amount; s.move(0.05); let b = s.amount, t = s.transform; s.move(0.13); let c = s.amount; s.move(0.42); let d = s.amount
print(abs(a) < 0.01, b > 0.6, t.a > 1.5, abs(t.a * t.d - t.b * t.c - 1) < 0.001, c < 0, abs(d) < 0.02, s.isStill(0.43), !s.isStill(0.2))`);
    execFileSync("xcrun", ["swiftc", join(dir, "main.swift"), at("../app/Sources/OpenSkydive/PointerStretch.swift"), "-o", join(dir, "t")], { stdio: "pipe" });
    assert.equal(execFileSync(join(dir, "t")).toString().trim(), Array(8).fill("true").join(" "));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
