// A pattern that lights up once is seen in its order (native/Sources/OSDNativeSupport/Flashes.swift), compiled and run on a Mac only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
test("what lights up is seen in its order, at once or one after the other, and nothing else is taken for it", { skip: (process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0) && "needs swiftc on macOS" }, () => {
  const bin = join(mkdtempSync(join(tmpdir(), "flash-")), "checks");
  execFileSync("xcrun", ["swiftc", "-O", "-parse-as-library", at("native/Sources/OSDNativeSupport/Flashes.swift"), at("test/fixtures/flashes-checks.swift"), "-o", bin]);
  const said = execFileSync(bin, { encoding: "utf8" });
  assert.match(said, /all checks passed/, said);
});
