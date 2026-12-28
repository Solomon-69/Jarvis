// Words saved under a name that ends in .rtf or .docx make a file that can be opened (src/agent/native-tools/rich-text.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exec } from "../src/agent/native-tools/sh.js";
import { isRich, textIn, writeText } from "../src/agent/native-tools/rich-text.js";

const mac = { skip: process.platform !== "darwin" }, TEXT = "Dear Félix,\n\nThank you for the book about whales — 20 €.\n\nTheo";
test("a page of words is a real .rtf or .docx, accents and all, and a .txt stays plain", mac, async () => {
  const dir = mkdtempSync(join(tmpdir(), "rich-"));
  for (const [name, starts] of [["a.rtf", "{\\rtf1"], ["b.docx", "PK"], ["c.txt", "Dear"]]) {
    const f = join(dir, name); await writeText(f, TEXT, exec);
    assert.ok(readFileSync(f, "latin1").startsWith(starts), name); assert.equal((await textIn(f, exec)).trim(), TEXT, name);
  }
  assert.ok(isRich("X.RTF")); assert.ok(!isRich("x.md")); assert.equal(await textIn(join(dir, "none.rtf"), exec), null);
});

test("short marks become a page: title, table, list and bold; signs stay signs; anything without a real table stays as it is", async () => {
  const { fromMarks, isPage } = await import("../src/agent/native-tools/rich-text.js");
  const page = fromMarks("# Oslo with the children\n| Place | Adult |\n|---|:--:|\n| Fram <Museum> | 180 kr & more |\n| a \\| b | **free** |\n\nBook the Fram first.\n- one\n- two");
  assert.ok(isPage(page));
  assert.equal(page, "<h1>Oslo with the children</h1>\n<table><tr><th>Place</th><th>Adult</th></tr><tr><td>Fram &lt;Museum&gt;</td><td>180 kr &amp; more</td></tr><tr><td>a | b</td><td><b>free</b></td></tr></table>\n<p>Book the Fram first.</p>\n<ul><li>one</li><li>two</li></ul>");
  for (const same of ["Dear Anna,\n- milk\n- bread", "# only a title", "a | b\nc | d", "| one row | only |", "| x |\n| y |", "<h1>Page</h1><table><tr><td>| a | b |</td></tr></table>"]) assert.equal(fromMarks(same), same);
});

test("a column of a table is a little wider than its longest word, so that TextEdit does not break it", { skip: process.platform !== "darwin" }, async () => {
  const f = join(mkdtempSync(join(tmpdir(), "rich-")), "r.rtf"); await writeText(f, "<table><tr><td>Danube</td><td>2,850 km é</td></tr></table>", exec);
  const w = Number(/\\clwWidth(\d+)/.exec(readFileSync(f, "latin1"))[1]); assert.ok(w > 900 && w < 1400, `${w}`); assert.match(await textIn(f, exec), /2,850 km é/);
});
