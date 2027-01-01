// Excalidraw's welcome words in the drawing window: whole or not at all, from the first moment (Solomon, 1 Jan 2027: "that should not be cut off").
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), noSwift = process.platform !== "darwin" || spawnSync("xcrun", ["--find", "swiftc"]).status !== 0;

test("the words at the top left stand inside the strip that is seen, and are left out where there is no strip", { skip: noSwift && "needs swiftc on macOS" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "welcome-"));
  try {
    writeFileSync(join(dir, "main.swift"), "print(Welcome.style(past: 460, strip: 236)); print(Welcome.style(past: 460, strip: 0))");
    execFileSync("xcrun", ["swiftc", join(dir, "main.swift"), at("../draw/Sources/JarvisDraw/Welcome.swift"), "-o", join(dir, "t")], { stdio: "pipe" });
    const [wide, none] = execFileSync(join(dir, "t")).toString().trim().split("\n");
    const left = +wide.match(/left:(\d+)px/)[1], width = +wide.match(/width:(\d+)px/)[1];
    assert.ok(left >= 460 - 236 && left + width <= 460, `${left} to ${left + width}`);
    assert.match(none, /\.welcome-screen-decor-hint\{display:none/);
    for (const css of [wide, none]) assert.doesNotMatch(css, /['"\\]/); // it stands in quotes in the page's script
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the page gets its dress before it shows anything, and its own look back when the user has the whole page", () => {
  const board = readFileSync(at("../draw/Sources/JarvisDraw/Board.swift"), "utf8");
  assert.match(board, /addUserScript\(WKUserScript\(source: Self\.dressed\(.*injectionTime: \.atDocumentStart/);
  assert.match(board, /getElementById\('jarvis-welcome'\)\?\.remove\(\)/);
});
