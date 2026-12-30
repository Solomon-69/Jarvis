// The word under the orb: listening, working, speaking, in the order of a request.
import { test } from "node:test"; import assert from "node:assert/strict"; import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs"; import { join } from "node:path"; import { tmpdir } from "node:os"; import { fileURLToPath } from "node:url";

test("listening, working, a step, speaking, listening again", { skip: process.platform !== "darwin" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "word-")), main = join(dir, "main.swift"), f = (d, r, s, l, e) => `StatusWord.now(doing: ${d}, running: ${r}, speaking: ${s}, listening: ${l}, onlyEar: ${e}).rawValue`;
  writeFileSync(main, `print([${[f(false, false, false, true, false), f(false, true, false, true, false), f(true, true, false, true, false), f(true, true, true, true, false), f(false, true, true, true, false), f(false, false, true, true, false), f(false, false, false, true, false), f(false, false, false, false, true)].join(", ")}].joined(separator: " "))`);
  execFileSync("xcrun", ["swiftc", "-o", join(dir, "t"), main, fileURLToPath(new URL("../app/Sources/OpenSkydive/StatusWord.swift", import.meta.url))]);
  assert.equal(String(execFileSync(join(dir, "t"))).trim(), "listening working doing doing speaking speaking listening ear");
});
