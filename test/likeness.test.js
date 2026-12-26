// The hands find the same thing again after it moved (native/Sources/OSDNativeSupport/Likeness.swift), compiled and run on a Mac only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
test("the same thing is found after it moved, something else is not taken for it", { skip: (process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0) && "needs swiftc on macOS" }, () => {
  const bin = join(mkdtempSync(join(tmpdir(), "like-")), "checks");
  execFileSync("xcrun", ["swiftc", "-O", "-parse-as-library", at("native/Sources/OSDNativeSupport/Likeness.swift"), at("test/fixtures/likeness-checks.swift"), "-o", bin]);
  const said = execFileSync(bin, { encoding: "utf8" });
  assert.match(said, /all checks passed/, said);
});
