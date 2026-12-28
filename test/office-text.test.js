import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { runMore } from "../src/agent/native-tools/files-more.js";
import { officeText } from "../src/agent/native-tools/office-text.js";
import { zip } from "../src/slides/zip.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "office-")));
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const BOOK = (sheets, more = "") => `<?xml version="1.0"?><workbook xmlns:r="${REL}">${more}<sheets>${sheets}</sheets></workbook>`;
const RELS = (n) => `<Relationships>${Array.from({ length: n }, (_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`;
const file = (name, list) => { const f = join(home, name); writeFileSync(f, zip(list)); return f; };

const orders = file("Orders.xlsx", [
  ["xl/workbook.xml", BOOK('<sheet name="Orders &amp; more" sheetId="1" r:id="rId1"/><sheet name="Old" sheetId="2" state="hidden" r:id="rId2"/>')], ["xl/_rels/workbook.xml.rels", RELS(2)],
  ["xl/sharedStrings.xml", '<sst><si><t>Member</t></si><si><r><t>Anna </t></r><r><t>Weber</t></r></si><si><t xml:space="preserve">Paul Lind\u00a0</t></si><si><t>Sent back</t></si></sst>'],
  ["xl/styles.xml", '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="[$-407]dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="0.00 &quot;days&quot;"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="20"/></cellXfs></styleSheet>'],
  ["xl/worksheets/sheet1.xml", `<worksheet><cols><col min="3" max="3" hidden="1"/></cols><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>3</v></c></row>
<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="1"><v>46095</v></c><c r="C2" t="b"><v>1</v></c><c r="D2"><f>1+1</f><v>2</v></c></row>
<row r="4" hidden="1"><c r="A4" t="s"><v>2</v></c><c r="B4" s="2" t="n"><v>46096</v></c><c r="C4"/><c r="D4" s="3"><v>7.5</v></c><c r="E4" s="4"><v>0.5</v></c></row></sheetData></worksheet>`],
  ["xl/worksheets/sheet2.xml", '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>old</t></is></c></row></sheetData></worksheet>']]);

test("an Excel file is read without an app: days as days, formulas as their results", () => {
  const t = officeText(orders);
  assert.match(t, /# Sheet “Orders & more”/);
  assert.match(t, /^2 \| Anna Weber \| 2026-03-14 \| TRUE \| 2 \| $/m);
  assert.match(t, /^4 \| Paul Lind \| 2026-03-15 \|  \| 7\.5 \| 12:00$/m);
});

test("what the window would not show is said: hidden column, row and sheet, and an invisible space", () => {
  const t = officeText(orders);
  assert.match(t, /column C “Sent back”/);
  assert.match(t, /hidden rows[^\n]*: 4/);
  assert.match(t, /invisible space[^\n]*: A4/);
  assert.match(t, /“Old” \(hidden\)/);
});

test("the slides of a presentation come in their order", () => {
  const slide = (s) => `<p:sld><a:p><a:pPr/><a:r><a:t>${s}</a:t></a:r><a:r><a:t> here</a:t></a:r></a:p></p:sld>`;
  const f = file("Talk.pptx", [["ppt/slides/slide10.xml", slide("Ten")], ["ppt/slides/slide2.xml", slide("Two")]]);
  assert.equal(officeText(f), "# Slide 2\nTwo here\n\n# Slide 10\nTen here");
});

test("the files tool reads them, alone and with the whole folder; a broken one is said to be broken", async () => {
  writeFileSync(join(home, "Broken.xlsx"), deflateRawSync("no office file"));
  writeFileSync(join(home, "Windows.csv"), Buffer.from("Stadt;L\xfcbeck", "latin1"));
  assert.match((await runMore("read", { path: "~/Orders.xlsx" }, { home })).text, /^ok: text of ~\/Orders\.xlsx[\s\S]*Anna Weber/);
  const all = (await runMore("read", { path: "~" }, { home })).text;
  assert.match(all, /## Broken\.xlsx\n\(not read: this is not a whole Office file/);
  assert.match(all, /Stadt;Lübeck/);
  assert.match(all, /## Orders\.xlsx[\s\S]*Anna Weber/);
  assert.match((await runMore("read", { path: "~/Broken.xlsx" }, { home })).text, /^error: this is not a whole Office file/);
});
