import { execFileSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { amount, dayOf, runMakeTable } from "../src/agent/native-tools/make-table.js";
import { officeRows, officeText } from "../src/agent/native-tools/office-text.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "table-"))), put = (n, t) => writeFileSync(join(home, n), t), run = (a) => runMakeTable(a, { home }).text;

test("a list of receipts becomes an Excel file with sums that are formulas", () => {
  put("r.txt", "21.01.2026  Deutsche Bahn  66,48 EUR\n03.01.2026  Aldi  1.076,54 EUR\n\n05.01.2026  Rewe  0,06 EUR\nthank you for shopping\n");
  const said = run({ from: "~/r.txt", to: "~/R.xlsx", sort: ["Date"], sum: { of: "Amount", by: "Kind" },
    columns: [{ name: "Date", from: 1, as: "date" }, { name: "Shop", from: 2 }, { name: "Kind", from: 2, map: { food: ["Rewe", "Aldi"], travel: ["Deutsche Bahn"] } }, { name: "Amount", from: 3, as: "money" }] });
  assert.match(said, /3 rows from 4 lines\. Sums \(Amount\): food 1076\.60, travel 66\.48, all 1143\.08\./);
  assert.match(said, /left out, line 4 “thank you for shopping”/);
  const t = officeText(join(home, "R.xlsx"));
  assert.match(t, /^2 \| 2026-01-03 \| Aldi \| food \| 1076\.54$/m);
  assert.match(t, /^6 \|  \|  \| food \| 1076\.6$/m);
});

test("doubles go whatever their capitals and spaces, and the rest is all there", () => {
  put("a.txt", "Anna Weber; Lindenweg 3; 24103 Kiel\nANNA WEBER ; lindenweg 3; 24103  kiel\nben koch-lind; Ringstr. 1; 04109 leipzig\n");
  const said = run({ from: "~/a.txt", to: "~/A.xlsx", unique: true, sort: ["Town", "Name"],
    columns: [{ name: "Name", from: 1, as: "name" }, { name: "Street", from: 2, as: "name" }, { name: "Postcode", from: 3, take: "^\\d{5}" }, { name: "Town", from: 3, take: "^\\d{5}\\s+(.+)", as: "name" }] });
  assert.match(said, /2 rows from 3 lines\. 1 doubles left out/);
  assert.deepEqual(officeRows(join(home, "A.xlsx")).slice(1), [["Anna Weber", "Lindenweg 3", "24103", "Kiel"], ["Ben Koch-Lind", "Ringstr. 1", "04109", "Leipzig"]]);
});

test("a file of the user's is never written over, one of its own is", () => {
  put("Mine.xlsx", "x");
  assert.match(run({ to: "~/Mine.xlsx", rows: [["A"], ["1"]] }), /^error: .*is the user's/);
  assert.match(run({ to: "~/New.csv", rows: [["Name", "Sum"], ["Koch, Ben", 2]] }), /^ok/);
  assert.match(run({ to: "~/New.csv", rows: [["Name", "Sum"], ["Koch, Ben", 3]] }), /^ok/);
  assert.equal(readFileSync(join(home, "New.csv"), "utf8"), '\ufeffName,Sum\n"Koch, Ben",3\n');
});

test("an Excel file can be the source, by its headings; an unknown name in a group is told", () => {
  assert.match(run({ to: "~/S.xlsx", rows: [["Town", "Price"], ["Kiel", 5], ["Ulm", 7]] }), /^ok/);
  const said = run({ from: "~/S.xlsx", to: "~/T.xlsx", sort: ["-Price"], columns: [{ name: "Place", from: "town", map: { north: ["Kiel"] } }, { name: "Price", from: "Price", as: "money" }] });
  assert.match(said, /“Ulm” is in no group of Place/);
  assert.deepEqual(officeRows(join(home, "T.xlsx")), [["Place", "Price"], ["Ulm", "7"], ["north", "5"]]);
});

test("a long Excel list is worked on whole, not only its first 2000 rows", () => {
  assert.match(run({ to: "~/Long.xlsx", rows: [["Nr"], ...Array.from({ length: 3000 }, (_, i) => [i + 1])] }), /^ok/);
  assert.match(run({ from: "~/Long.xlsx", to: "~/Long2.xlsx", columns: [{ name: "Nr", from: "Nr", as: "number" }], sum: { of: "Nr" } }), /3000 rows from 3000 lines\. Sums \(Nr\): all 4501500\.00/);
});

test("amounts and days in the ways people write them", () => {
  assert.deepEqual(["1.234,50 €", "1,234.50", "12,5", "EUR 3", "-4.20", "1.234", "0.125", "no"].map(amount), [1234.5, 1234.5, 12.5, 3, -4.2, 1234, 0.125, null]);
  assert.deepEqual(["03.05.2026", "3/5/26", "2026-5-3", "3 May 2026", "May 3rd, 2026", "31.02.2026"].map((d) => dayOf(d)), [...Array(5).fill("2026-05-03"), null]);
  assert.equal(dayOf("5/3/2026", true), "2026-05-03");
});

test("a sum asked for with ready rows stands in the file, or is refused; never left out without a word", () => {
  const rows = [["No", "Town", "Price"], ["b", "Kiel", 5.5], ["a", "Ulm", "7"]];
  assert.match(run({ to: "~/R.xlsx", rows, sum: { of: "Price" }, sort: ["No"] }), /^ok: made ~\/R\.xlsx: 2 rows\. Sums \(Price\): all 12\.50/);
  const got = officeRows(join(home, "R.xlsx")); assert.deepEqual(got.slice(0, 3), [["No", "Town", "Price"], ["a", "Ulm", "7"], ["b", "Kiel", "5.5"]]); assert.ok(got.at(-1).includes("Total") && got.at(-1).includes("12.5"), JSON.stringify(got));
  assert.match(run({ to: "~/F.xlsx", rows: [["Price", "Twice"], [2, "=A2*2"], [3, "=A3*2"]], sum: { of: "Twice" } }), /^ok.*as formulas/); assert.ok(officeRows(join(home, "F.xlsx")).at(-1).includes("10"), JSON.stringify(officeRows(join(home, "F.xlsx"))));
  assert.match(run({ to: "~/Q.xlsx", rows, sum: { of: "Cost" } }), /^error: there is no column “Cost”/); assert.match(run({ to: "~/Q.xlsx", rows, unique: true }), /^error: unique/);
  assert.match(run({ to: "~/Q.xlsx", rows, sum: { of: "Town" } }), /^error: “Town” has to be a number/);
});

test("long results are shown with two decimals and keep their value; counts, years and small shares stay as they are", () => {
  const styles = (n) => execFileSync("/usr/bin/unzip", ["-p", join(home, n), "xl/worksheets/sheet1.xml"], { encoding: "utf8" });
  run({ to: "~/L.xlsx", rows: [["Year", "Rent", "Share"], [2026, "=1000/7", "=1/7"], [2027, 20, "=2/7"]] });
  const x = styles("L.xlsx"); assert.match(x, /r="B2" s="3"/); assert.match(x, /r="B3" s="3"/); assert.doesNotMatch(x, /r="[AC][23]" s=/);
  assert.match(officeRows(join(home, "L.xlsx"))[1][1], /^142\.857/);
});

test("a long list is summed up by groups and months in one call, lines left out are counted, and falls are told", () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-")));
  writeFileSync(join(home, "Sales.csv"), "date,region,product,pieces,price each,returned\n2026-01-03,North,Seeds,2,10.50,no\n2026-01-09,North,Seeds,1,4,yes\n2026-02-01,North,Seeds,1,1.25,no\n2026-02-05,South,Pots,3,2,no\n2026-03-05,South,Pots,1,2,no\n2026-10-05,South,Pots,5,2,no\n");
  const ask = { from: "~/Sales.csv", to: "~/By month.xlsx", columns: [{ name: "Month", from: "date", take: "^\\d{4}-\\d{2}" }, { name: "Region", from: "region" }, { name: "Product", from: "product" }, { name: "Turnover", from: "pieces", times: "price each", as: "money" }], pivot: { rows: ["Region", "Product"], across: "Month", of: "Turnover" } };
  const all = runMakeTable(ask, { home }).text; assert.match(all, /6 rows from 6 lines summed up/); assert.match(all, /North \| Seeds \| 25 \| 1\.25 \| 0 \| 0 \| 26\.25/); assert.match(all, /Largest falls[^\n]*: North Seeds, 2026-01 to 2026-02: 25 to 1\.25 \(-23\.75\)/);
  const less = runMakeTable({ ...ask, without: { returned: "yes" } }, { home }).text; assert.match(less, /1 lines left out by without/); assert.match(less, /Total \|  \| 21 \| 7\.25 \| 2 \| 10 \| 40\.25/);
  const back = officeRows(join(home, "By month.xlsx")); assert.deepEqual(back[0].map(String), ["Region", "Product", "2026-01", "2026-02", "2026-03", "2026-10", "Total"]); assert.equal(Number(back.at(-1).at(-1)), 40.25);
  assert.match(runMakeTable({ ...ask, only: { colour: "red" } }, { home }).text, /^error: there is no part “colour”/); assert.match(runMakeTable({ ...ask, pivot: { rows: ["Region"] } }, { home }).text, /North \| 3\n/);
});

test("several sheets in one file: each with its rows, sums and days, formulas look across, one of them changed later", () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))), to = "~/Week.xlsx", rows = (x) => [["Lesson", "Monday", "Tuesday"], [1, x, "German"], [2, "Sport", ""]];
  const r = runMakeTable({ to, sheets: [{ name: "5A", rows: rows("Maths") }, { name: "5B/late", rows: rows("English") }, { name: "Costs", rows: [["What", "Price"], ["Balls", 10.5], ["Nets", 20]], sum: { of: "Price" } }, { name: "All", rows: [["What", "Sum"], ["Costs", "=Costs!B2+Costs!B3"]] }] }, { home }).text;
  assert.match(r, /^ok: made ~\/Week\.xlsx: 4 sheets: “5A” 2 rows; “5B-late” 2 rows; “Costs” 2 rows\. Sums \(Price\): all 30\.50; “All” 1 rows/);
  const text = officeText(join(home, "Week.xlsx")); assert.match(text, /# Sheet “5A”[\s\S]*Maths[\s\S]*# Sheet “5B-late”[\s\S]*English[\s\S]*# Sheet “Costs”[\s\S]*30\.5[\s\S]*# Sheet “All”[\s\S]*Costs \| 30\.5/);
  assert.match(runMakeTable({ to, change: { "5B-late!B2": "Music" } }, { home }).text, /^ok/); assert.match(officeText(join(home, "Week.xlsx")), /Maths[\s\S]*Music/);
  assert.match(runMakeTable({ to, sheets: [{ name: "a", rows: rows("x") }, { name: "A", rows: rows("y") }] }, { home }).text, /^error: two sheets are called/); assert.match(runMakeTable({ to, sheets: [{ name: "Empty", rows: [] }] }, { home }).text, /^error: sheet “Empty”/);
  assert.match(runMakeTable({ to: "~/a.csv", sheets: [{ name: "a", rows: rows("x") }] }, { home }).text, /^error: only an \.xlsx/); assert.match(runMakeTable({ to, from: "~/x.csv", sheets: [{ rows: rows("x") }] }, { home }).text, /^error: sheets holds/);
});
