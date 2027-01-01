// "You were too fast", "say that again": the last answer is shown again. Words of a real request must never be taken for it: "a photo of a steam train"
// holds the letters of "too fast", and the spoken request was lost without a word (1 January 2027).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const mac = process.platform === "darwin" && (() => { try { execFileSync("xcrun", ["swiftc", "--version"], { stdio: "ignore" }); return true; } catch { return false; } })();
const cases = [
  ["Draw a photo of a steam train.", ""], ["Draw a photo of a stone bridge", ""], ["Send the photo fast", ""], ["Is it too faster", ""], ["Open Notes", ""],
  ["Too fast!", "tooFast"], ["That was too fast", "tooFast"], ["I didn't catch that", "tooFast"], ["I didn’t see it", "tooFast"],
  ["Say that again, please", "again"], ["What did you say?", "again"], ["The previous reply", "earlier"],
  ["太快了", "tooFast"], ["刚才 说什么？", "again"], ["上一条回复", "earlier"],
];

test("only whole words ask for the last answer again", { skip: !mac }, () => {
  const dir = mkdtempSync(join(tmpdir(), "again-"));
  try {
    const source = readFileSync("app/Sources/OpenSkydive/ReplyRecall.swift", "utf8").split("extension HUDModel")[0];
    const main = `${source}\nawait MainActor.run { for s in ${JSON.stringify(cases.map((c) => c[0]))} { print(ReplyRecall.ask(s).map { "\\($0)" } ?? "") } }\n`;
    writeFileSync(join(dir, "main.swift"), main);
    execFileSync("xcrun", ["swiftc", "-swift-version", "5", "-o", join(dir, "a"), join(dir, "main.swift")], { stdio: "pipe" });
    const out = execFileSync(join(dir, "a"), { encoding: "utf8" }).split("\n");
    cases.forEach(([said, want], i) => assert.equal(out[i], want, said));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
