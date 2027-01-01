import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyOf, docx } from "../src/docx/write.js";
import { fromMarks } from "../src/agent/native-tools/rich-text.js";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const page = fromMarks("# {blue: Museums in Porto}\n| Museum | Hours |\n| Serralves & park | 10:00–18:00 |\n| Casa <b> | **closed** |\nCheck first.\n- one\n- two", { heading: true });
test("a table is a real table: as many rows and cells as were written", () => {
  const x = bodyOf(page);
  assert.equal(x.match(/<w:tr>/g).length, 3); assert.equal(x.match(/<w:tc>/g).length, 6);
  assert.match(x, /Serralves &amp; park/); assert.match(x, /Casa &lt;b&gt;/); assert.match(x, /<w:color w:val="0050C8"\/>.*Museums in Porto/); assert.match(x, /Heading1/);
  assert.match(x, /Check first\.[\s\S]*• [\s\S]*one/);
});
test("numbers, line breaks, sizes, a short row and words outside the cells do no harm", () => {
  const x = bodyOf('<style>p{color:red}</style><ol><li>a<li>b</ol><p style="font-size:30pt;color:#0af">Big<br>two</p><table><tr><td>1</td><td>2</td></tr> x <tr><td>3</td></tr></table>');
  assert.match(x, /1\. /); assert.match(x, /2\. /); assert.match(x, /<w:color w:val="00AAFF"\/><w:sz w:val="60"\/>/); assert.equal(x.match(/<w:tc>/g).length, 4); assert.doesNotMatch(x, /p\{color/);
});
test("macOS reads it with its table", { skip: process.platform !== "darwin" }, () => {
  const f = join(mkdtempSync(join(tmpdir(), "docx-")), "a.docx"); writeFileSync(f, docx(page)); assert.equal(readFileSync(f).toString("latin1", 0, 2), "PK");
  const html = execFileSync("/usr/bin/textutil", ["-convert", "html", "-stdout", f], { encoding: "utf8" });
  assert.match(html, /<table/); assert.match(html, /10:00–18:00/);
});
