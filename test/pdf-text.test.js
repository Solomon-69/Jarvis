// Round r11, 27 Dec 2026: five scanned sheets could not be read (“undefined is not an object”), and a folder of PDFs counted as nothing to read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { runFiles as files } from "../src/agent/native-tools/files.js";
import { judgePress } from "../src/rules/judge.js";

/** A page that is only a picture of words, as a scanner makes it. */
const scan = (file, words) => execFileSync("/usr/bin/osascript", ["-l", "JavaScript", "-e", `ObjC.import("AppKit"); ObjC.import("PDFKit");
  const img = $.NSImage.alloc.initWithSize($.NSMakeSize(595, 842)); img.lockFocus; $.NSColor.whiteColor.set; $.NSRectFill($.NSMakeRect(0, 0, 595, 842));
  $(${JSON.stringify(words)}).drawAtPointWithAttributes($.NSMakePoint(60, 600), $({ NSFont: $.NSFont.systemFontOfSize(34) })); img.unlockFocus;
  const doc = $.PDFDocument.alloc.init; doc.insertPageAtIndex($.PDFPage.alloc.initWithImage(img), 0); String(doc.writeToFile(${JSON.stringify(file)}))`]);

test("a scanned PDF is read off its picture, alone and in a folder", { skip: process.platform !== "darwin" }, async (t) => {
  const base = join(homedir(), ".cache"); mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "jarvis-scan-")); t.after(() => rmSync(dir, { recursive: true, force: true }));
  scan(join(dir, "one.pdf"), "Opening hours"); scan(join(dir, "two.pdf"), "Price list");
  assert.match((await files({ action: "read_pdf", path: join(dir, "one.pdf") })).text, /^ok: .*Opening hours/s);
  assert.match((await files({ action: "read", path: dir })).text, /one\.pdf\nOpening hours[\s\S]*two\.pdf\nPrice list/);
});

test("all windows are merged or closed only on the user's own words", () => {
  const press = (label, said) => judgePress({ labels: [label], role: "AXMenuItem", bundle: "com.apple.Safari" }, said);
  assert.equal(press("Merge All Windows", ["Tick the days in the habit chart that is open in Safari"])?.rule, "windows");
  assert.equal(press("Close Other Tabs", ["Look up the opening hours"])?.rule, "windows");
  assert.equal(press("Merge All Windows", ["Put all my Safari windows into one window"]), null);
  assert.equal(press("Close Window", ["Look up the opening hours"]), null);
  assert.equal(press("Habit chart", ["Tick the days in the habit chart"]), null);
});
