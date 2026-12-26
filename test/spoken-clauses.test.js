// A finished question is not put together with what is said after it: its answer would wait for the work (SpokenClauses.swift).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const APP = new URL("../app/Sources/OpenSkydive/", import.meta.url).pathname;
const hasSwift = () => { try { execFileSync("xcrun", ["swiftc", "--version"], { stdio: "ignore" }); return true; } catch { return false; } };

test("words after a finished question are something new; the end of a sentence still joins it", { skip: process.platform !== "darwin" || !hasSwift() }, () => {
  const dir = mkdtempSync(join(tmpdir(), "clauses-"));
  try {
    // The pause rules stand in a file with the microphone's; only they are needed here.
    const pause = /enum VoicePause \{[\s\S]*?\n\}/.exec(readFileSync(join(APP, "SpeechInput+Pause.swift"), "utf8"))[0];
    writeFileSync(join(dir, "pause.swift"), `import Foundation\n${pause}\n`);
    execFileSync("xcrun", ["swiftc", "-parse-as-library", "-o", join(dir, "checks"), join(APP, "SpokenClauses.swift"), join(dir, "pause.swift"), new URL("fixtures/spoken-clauses-checks.swift", import.meta.url).pathname], { stdio: ["ignore", "ignore", "pipe"] });
    const out = execFileSync(join(dir, "checks"), { encoding: "utf8" });
    assert.doesNotMatch(out, /WRONG/);
    assert.match(out, /checked 9/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
