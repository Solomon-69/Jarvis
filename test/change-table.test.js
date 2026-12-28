import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changeAsked, runChangeTable } from "../src/agent/native-tools/change-table.js";
import { runMakeTable } from "../src/agent/native-tools/make-table.js";
import { officeText, parts } from "../src/agent/native-tools/office-text.js";
import { zip } from "../src/slides/zip.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "change-"))), at = (n) => join(home, n), R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const run = (a, said = "The rent goes up, change it in the budget") => { try { return runChangeTable(a, { home, said }).text; } catch (e) { return `error: ${e.message}`; } }, line = (n, r) => officeText(at(n)).split("\n").find((l) => l.startsWith(`${r} |`));
const picture = Buffer.from([0x89, 0x50, 0xff, 0x00, 0xfe, 0x80]);

/** A budget as Excel writes one: shared words, a copied formula, a sum on another sheet, a day, a chart, a picture, the list of formulas. */
function budget(name, { sheet = "", more = [], below = "" } = {}) {
  const rows = `<row r="1" spans="1:4"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
<row r="2" spans="1:4" ht="22"><c r="A2" t="s"><v>4</v></c><c r="B2" s="2"><v>800</v></c><c r="C2"><v>12</v></c><c r="D2" s="2"><f t="shared" ref="D2:D3" si="0">B2*C2</f><v>9600</v></c></row>
<row r="3" spans="1:4"><c r="A3" t="s"><v>5</v></c><c r="B3" s="2"><v>50</v></c><c r="C3"><v>12</v></c><c r="D3" s="2"><f t="shared" si="0"/><v>600</v></c></row>
<row r="5" spans="1:4"><c r="A5" s="1"><v>46095</v></c><c r="D5" s="2"><f>SUM(D2:D3)</f><v>10200</v></c></row>${below}`;
  writeFileSync(at(name), zip([["[Content_Types].xml", '<Types><Override PartName="/xl/calcChain.xml" ContentType="calcChain+xml"/><Override PartName="/xl/workbook.xml" ContentType="x"/></Types>'],
    ["xl/workbook.xml", `<workbook xmlns:r="${R}"><sheets><sheet name="Costs" sheetId="1" r:id="rId1"/><sheet name="All in all" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="Total">Costs!$D$5</definedName></definedNames><calcPr calcId="191029"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${R}/calcChain" Target="calcChain.xml"/></Relationships>`],
    ["xl/calcChain.xml", "<calcChain/>"], ["xl/media/image1.png", picture], ["xl/charts/chart1.xml", "<c:chart>ünchanged</c:chart>"],
    ["xl/sharedStrings.xml", `<sst>${["What", "A month", "Months", "A year", "Rent & heating", "Phone"].map((s) => `<si><t>${s.replace("&", "&amp;")}</t></si>`).join("")}</sst>`],
    ["xl/styles.xml", '<styleSheet><cellXfs count="3"><xf numFmtId="0" fontId="0"/><xf numFmtId="14" fontId="0"/><xf numFmtId="4" fontId="1"/></cellXfs></styleSheet>'],
    ["xl/worksheets/sheet1.xml", `<worksheet><dimension ref="A1:D5"/><cols><col min="1" max="1" width="30"/></cols><sheetData>${rows}</sheetData>${sheet}<drawing r:id="rId1"/></worksheet>`],
    ["xl/worksheets/sheet2.xml", '<worksheet><sheetData><row r="1"><c r="A1"><f>Total/12</f><v>850</v></c><c r="B1"><f>WEEKDAY(Costs!A5)</f><v>7</v></c><c r="C1"><f>XIRR(Costs!B2:B3,Costs!C2:C3)</f><v>1</v></c></row></sheetData></worksheet>'], ...more]));
}

test("one number is changed, and every sum that hangs on it with it, on the other sheet too", () => {
  budget("Budget.xlsx"); const said = run({ to: "~/Budget.xlsx", change: { B2: 840 } });
  assert.match(said, /^ok: changed ~\/Budget\.xlsx: Costs!B2 \(Rent & heating\) 800 → 840\. With it moved: Costs!D2 \(Rent & heating\) 9600 → 10080; Costs!D5 10200 → 10680; All in all!A1 850 → 890\. Only Excel can work out[^.]*All in all!C1 1 → =XIRR/);
  assert.equal(line("Budget.xlsx", 2), "2 | Rent & heating | 840 | 12 | 10080"); assert.match(officeText(at("Budget.xlsx")), /^1 \| 890 \| 7 \| =XIRR\(.*\) \(no result yet\)$/m);
});

test("everything else in the file is as it was: picture, chart, widths, looks, untouched cells", () => {
  budget("Same.xlsx"); const old = parts(readFileSync(at("Same.xlsx"))); run({ to: "~/Same.xlsx", change: { B2: 840 } }); const now = parts(readFileSync(at("Same.xlsx"))), sheet = now.get("xl/worksheets/sheet1.xml")();
  for (const n of ["xl/media/image1.png", "xl/charts/chart1.xml", "xl/sharedStrings.xml", "xl/styles.xml"]) assert.deepEqual(now.get(n).raw(), old.get(n).raw());
  assert.match(sheet, /<cols><col min="1" max="1" width="30"\/><\/cols>/); assert.match(sheet, /<row r="2" ht="22">/); assert.match(sheet, /<c r="B2" s="2"><v>840<\/v><\/c>/); assert.match(sheet, /<c r="B3" s="2"><v>50<\/v><\/c>/); assert.match(sheet, /<drawing r:id="rId1"\/>/);
  assert.match(sheet, /<c r="D3" s="2"><f>B3\*C3<\/f><v>600<\/v><\/c>/); // the copy of a formula whose first one was written anew stands by itself now
  assert.equal(now.has("xl/calcChain.xml"), false); assert.doesNotMatch(now.get("[Content_Types].xml")() + now.get("xl/_rels/workbook.xml.rels")(), /calcChain/); assert.match(now.get("xl/workbook.xml")(), /<calcPr calcId="191029" fullCalcOnLoad="1"\/>/);
});

test("words, days, emptied cells and a formula for several cells", () => {
  budget("Kinds.xlsx"); assert.match(run({ to: "~/Kinds.xlsx", change: { A3: "Phone <new>", A5: "2026-04-01", "E2:E3": "=D2/B2;", C3: null } }), /not written as Excel files have it/);
  const said = run({ to: "~/Kinds.xlsx", change: { A3: "Phone <new>", A5: "2026-04-01", "E2:E3": "=ROUND(D2/B2;1)", C3: null, F2: "2026-01-31", "All in all!B2": "007" } });
  assert.match(said, /A5 2026-03-14 → 2026-04-01/); assert.match(said, /D3 \(Phone <new>\) 600 → 0/);
  assert.equal(line("Kinds.xlsx", 2), "2 | Rent & heating | 800 | 12 | 9600 | 12 | 2026-01-31"); assert.equal(line("Kinds.xlsx", 3), "3 | Phone <new> | 50 |  | 0 | 0 | "); assert.match(officeText(at("Kinds.xlsx")), /^2 \|  \| 007 \| $/m);
});

test("rows go under the last one, a formula beside them goes on, and a table grows", () => {
  const T = `<table ref="A1:C3"><autoFilter ref="A1:C3"/></table>`;
  assert.match(run({ to: "~/List.xlsx", change: { A1: 1 } }), /^error: .*List/);
  runMakeTable({ to: "~/List.xlsx", rows: [["Tea", "Price", "Two"], ["Mint", 3, "=B2*2"], ["Rose", 4, "=B3*2"]] }, { home });
  assert.equal(line("List.xlsx", 3), "3 | Rose | 4 | 8"); // a formula in a new file has its result at once
  const z = parts(readFileSync(at("List.xlsx"))); writeFileSync(at("Table.xlsx"), zip([...[...z].map(([n, f]) => [n, f.raw()]), ["xl/worksheets/_rels/sheet1.xml.rels", `<Relationships><Relationship Id="rId1" Type="${R}/table" Target="../tables/table1.xml"/></Relationships>`], ["xl/tables/table1.xml", T]]));
  assert.match(run({ to: "~/Table.xlsx", add: [["Lime", 5], ["Fig", "6"]] }, "add lime and fig to the list"), /A4 empty → “Lime”; B4 \(Lime\) empty → 5; C4 \(Lime\) empty → 10/);
  assert.equal(line("Table.xlsx", 5), "5 | Fig | 6 | 12"); assert.equal(parts(readFileSync(at("Table.xlsx"))).get("xl/tables/table1.xml")(), T.replaceAll("C3", "C5"));
});

test("a row goes in above the sum, and the sum, the chart, the names and the rules reach to it", () => {
  const rels = [["xl/worksheets/_rels/sheet1.xml.rels", `<Relationships><Relationship Id="rId1" Type="${R}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`], ["xl/drawings/drawing1.xml", "<xdr:from><xdr:row>1</xdr:row></xdr:from><xdr:from><xdr:row>7</xdr:row></xdr:from>"], ["xl/charts/chart2.xml", "<c:f>Costs!$D$2:$D$3</c:f><c:f>'All in all'!$D$2:$D$3</c:f>"]];
  budget("Above.xlsx", { more: rels, sheet: '<autoFilter ref="A1:D3"/><mergeCells count="1"><mergeCell ref="B5:C5"/></mergeCells><conditionalFormatting sqref="B2:B3 D5"><cfRule><formula>$D$5&gt;1</formula></cfRule></conditionalFormatting>' });
  const said = run({ to: "~/Above.xlsx", add: [["Water", 20, 12], ["Bus", 10, 1]] }, "add water and the bus to the costs");
  assert.match(said, /Costs!A4 empty → “Water”; Costs!B4 \(Water\) empty → 20; Costs!C4 \(Water\) empty → 12; Costs!D4 \(Water\) empty → 240/); assert.match(said, /With it moved: Costs!D7 10200 → 10450; All in all!A1 850 → 870\.83333/);
  assert.equal(line("Above.xlsx", 5), "5 | Bus | 10 | 1 | 10"); assert.equal(line("Above.xlsx", 7), "7 | 2026-03-14 |  |  | 10450");
  const z = parts(readFileSync(at("Above.xlsx"))), sheet = z.get("xl/worksheets/sheet1.xml")();
  for (const s of ['<f>SUM(D2:D5)</f>', '<autoFilter ref="A1:D5"/>', '<mergeCell ref="B7:C7"/>', 'sqref="B2:B5 D7"', "<formula>$D$7&gt;1</formula>", '<row r="7"', '<c r="B4" s="2">']) assert.ok(sheet.includes(s), s);
  assert.equal(z.get("xl/charts/chart2.xml")(), "<c:f>Costs!$D$2:$D$5</c:f><c:f>'All in all'!$D$2:$D$3</c:f>"); assert.match(z.get("xl/drawings/drawing1.xml")(), /<xdr:row>1<.*<xdr:row>9</); assert.match(z.get("xl/workbook.xml")(), />Costs!\$D\$7<\/definedName>/);
});

test("a table Jarvis made itself, with its sums for each group below, takes a row too; a running sum goes on", () => {
  writeFileSync(at("r.txt"), "Rewe;10\nBahn;30\nAldi;5\n"); runMakeTable({ from: "~/r.txt", to: "~/Sums.xlsx", columns: [{ name: "Shop", from: 1 }, { name: "Kind", from: 1, map: { food: ["Rewe", "Aldi"], way: ["Bahn"] } }, { name: "Sum", from: 2, as: "money" }], sum: { of: "Sum", by: "Kind" } }, { home });
  assert.match(run({ to: "~/Sums.xlsx", add: [["Lidl", "food", 7.5]] }), /With it moved: C7 \(food\) 15 → 22\.5; C9 \(Total\) 45 → 52\.5/);
  runMakeTable({ to: "~/Run.xlsx", rows: [["In", "So far"], [1, "=SUM(A$2:A2)"], [2, "=SUM(A$2:A3)"]] }, { home }); run({ to: "~/Run.xlsx", add: [[5], [6]] });
  assert.deepEqual([3, 4, 5].map((r) => line("Run.xlsx", r)), ["3 | 2 | 3", "4 | 5 | 8", "5 | 6 | 14"]);
});

test("a file of the user's is only written to when they asked for a change", () => {
  budget("Mine.xlsx"); const old = readFileSync(at("Mine.xlsx"));
  for (const said of ["", "How much is the rent in Mine?", "Tell me what 840 would mean, but don't change the file"]) assert.match(run({ to: "~/Mine.xlsx", change: { B2: 1 } }, said), /^error: .*did not ask for a change/, said);
  assert.match(run({ from: "~/Mine.xlsx", to: "~/Copy.xlsx", change: { B2: 1 } }, "How much would it be?"), /^ok: changed ~\/Copy\.xlsx/); assert.deepEqual(readFileSync(at("Mine.xlsx")), old);
  for (const said of ["the rent goes up by 40 in July", "Set B7 to 5", "Add Anna", "It should be 12", "Die Miete ändern"]) assert.ok(changeAsked(said), said);
});

test("what cannot be done well is not begun, and the file stays", () => {
  const cases = [["Locked", { sheet: '<sheetProtection sheet="1"/>' }, { change: { B2: 1 } }, /protected/], ["Joined", { sheet: '<mergeCells count="1"><mergeCell ref="A2:B2"/></mergeCells>' }, { change: { B2: 1 } }, /joined cell: use A2/], ["Two", { sheet: "", below: '<row r="9"><c r="A9"><v>1</v></c><c r="B9"><v>2</v></c></row>' }, { add: [["x", 1]] }, /below the sum in row 5 of “Costs” stands more/],
    ["Where", {}, { change: { "Nowhere!B2": 1 } }, /no sheet “Nowhere”, only “Costs”, “All in all”/], ["What", {}, { change: { rent: 1 } }, /is no cell/], ["Open", {}, { change: { B2: 1 } }, /open in Excel/]];
  for (const [name, how, args, re] of cases) {
    budget(`${name}.xlsx`, how); if (name === "Open") writeFileSync(at("~$Open.xlsx"), "x"); const old = readFileSync(at(`${name}.xlsx`));
    assert.match(run({ to: `~/${name}.xlsx`, ...args }), re); assert.deepEqual(readFileSync(at(`${name}.xlsx`)), old);
  }
});

test("a circle of formulas and a long chain do not stop it", () => {
  runMakeTable({ to: "~/Chain.xlsx", rows: [["n"], [1], ...Array.from({ length: 1900 }, (_, i) => [`=A${i + 2}+1`])] }, { home }); assert.equal(line("Chain.xlsx", 1902), "1902 | 1901");
  assert.match(run({ to: "~/Chain.xlsx", change: { A2: 11 } }), /and 1888 more/); assert.equal(line("Chain.xlsx", 1902), "1902 | 1911");
  assert.match(run({ to: "~/Chain.xlsx", change: { B1: "=C1", C1: "=B1+1" } }), /Only Excel can work out.*B1/);
});
