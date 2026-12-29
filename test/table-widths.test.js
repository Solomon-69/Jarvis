// The columns and the window of a TextEdit page (Solomon's order of 28 December 2026: words broke as "decid ed" and "Approximatel y").
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { VIEW, laidOut, tablesIn, wide, widthsOf } from "../src/agent/native-tools/table-widths.js";
import { fromMarks, writeText } from "../src/agent/native-tools/rich-text.js";

const PORTO = "# Porto\n| Place | Hours | Adult | Child | Visit |\n| World of Discoveries | Tuesday–Friday, 10am–6pm; closed Monday, weekends and holidays from 10am to 8pm | Approximately €16–18 | Approximately €10–12 | Day 2 |\n\nBook first.";
const table = (text) => tablesIn(fromMarks(text))[0], sum = (l) => l.reduce((a, b) => a + b, 0);

test("every column holds its longest word, short texts stay on one line, and all of it fits the window", () => {
  const rows = table(PORTO), w = widthsOf(rows);
  rows.forEach((r) => r.forEach(({ text, bold }, i) => text.split(/[\s–—-]/).forEach((x) => assert.ok(wide(x, bold) <= w[i], `${x}: ${w[i]}`))));
  assert.ok(wide("World of Discoveries") <= w[0]); assert.ok(sum(w) + w.length * 14 <= VIEW.most);
});
test("more words than the window is wide: every column gives a little; a small table stays small", () => {
  const many = [Array.from({ length: 14 }, () => ({ text: "Undecidedness", bold: true }))]; assert.ok(sum(widthsOf(many)) + 14 * 14 <= VIEW.most);
  assert.ok(sum(widthsOf(table("| A | B |\n| x | y |"))) < 200);
});
test("cells over several columns and uneven rows are left as they are", () => {
  for (const html of ['<table><tr><td colspan="2">a</td></tr><tr><td>b</td><td>c</td></tr></table>', "<table><tr><td>a</td></tr><tr><td>b</td><td>c</td></tr></table>", "<p>no table</p>"]) assert.equal(laidOut("{\\rtf1\\deftab720 \\trowd\\clwWidth10\\cellx20\\pard}", html), "{\\rtf1\\deftab720 \\trowd\\clwWidth10\\cellx20\\pard}");
});
test("the page as macOS writes it opens in a window that is wide enough, and does not change while it grows", { skip: process.platform !== "darwin" }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "jarvis-wide-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = promisify(execFile), full = fromMarks(PORTO), begin = full.replace(/<tr><td>[^]*?<\/tr>/, "").replace("<p>Book first.</p>", "");
  await writeText(join(dir, "a.rtf"), full, run); await writeText(join(dir, "b.rtf"), begin, run, full);
  const [a, b] = ["a", "b"].map((n) => readFileSync(join(dir, `${n}.rtf`), "latin1")), nums = (s, k) => [...s.matchAll(new RegExp(`\\\\${k}(\\d+)`, "g"))].map((m) => +m[1]);
  assert.ok(nums(a, "vieww")[0] >= VIEW.least * 20 && nums(a, "vieww")[0] <= VIEW.most * 20); assert.deepEqual(nums(b, "vieww"), nums(a, "vieww"));
  assert.equal(nums(a, "clwWidth").length, 10); assert.equal(nums(b, "clwWidth").length, 5); assert.deepEqual(nums(b, "clwWidth"), nums(a, "clwWidth").slice(0, 5));
  const x = nums(a, "cellx").slice(0, 5); assert.deepEqual(x, [...x].sort((p, q) => p - q));
});
