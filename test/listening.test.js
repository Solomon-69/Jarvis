// Jarvis hears its name, keeps hearing it, and closes a conversation nobody goes on with (WakePhrase, ListeningCheck).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const at = (f) => fileURLToPath(new URL(f, import.meta.url));
const noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("the name, the restarts of the listening, and the end of a conversation", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), "listening-"));
  try {
    const exe = path.join(dir, "checks");
    execFileSync("xcrun", ["swiftc", "-parse-as-library", at("../app/Sources/OpenSkydive/WakePhrase.swift"), at("../app/Sources/OpenSkydive/OwnName.swift"), at("../app/Sources/OpenSkydive/NameSpellings.swift"), at("../app/Sources/OpenSkydive/ListeningCheck.swift"), at("fixtures/listening-checks.swift"), "-o", exe], { stdio: "pipe" });
    const r = spawnSync(exe, { encoding: "utf8" });
    assert.match(r.stdout, /all checks passed/, r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
