import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runMakeTable } from "../src/agent/native-tools/make-table.js";
import { keyOf, perhapsSame } from "../src/agent/native-tools/merge-table.js";
import { officeRows } from "../src/agent/native-tools/office-text.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "merge-"))), put = (n, t) => writeFileSync(join(home, n), t), run = (a) => runMakeTable(a, { home }).text, rows = (n) => officeRows(join(home, n));
put("club.csv", "Name;Mail;Town;Born\nAnna Weber;anna@x.de;Kiel;03.05.1990\nBen Koch;ben@x.de;Ulm;1.2.1985\nCleo Marx;cleo@x.de;Köln;09.09.1999\nDora Lang;dora@x.de;Bonn;\n");
put("phone.csv", "Full name,E-Mail,Phone,City\nWEBER ANNA,Anna@x.de,0431 123456,Lübeck\nBen Koch,ben@x.de,+49 731 9988776,Ulm\nEmil Frey,emil@x.de,0221 55,Trier\nDora Lang,dorra@x.de,0228 777888,Bonn\n");
runMakeTable({ to: "~/fees.xlsx", rows: [["Member", "Mail", "Fee", "Phone"], ["Anna Weber", "anna@x.de", 1.799, "(0431) 12 34-56"], ["Ben Koch", "ben@x.de", 40, "0731/9988776"], ["Ben Koch", "ben@x.de", 45.300000000000004, ""], ["Cleo Marx", "", 12, ""]] }, { home });
const files = [{ from: "~/club.csv" }, { from: "~/phone.csv", columns: { Name: "Full name", Mail: "E-Mail", Town: "City" } }, { from: "~/fees.xlsx", columns: { Name: "Member" } }];

test("three lists with different columns become one, and every contradiction is named", () => {
  const said = run({ to: "~/All.xlsx", files, key: ["Mail"], sort: ["Name"] });
  assert.match(said, /^ok: made ~\/All\.xlsx: 7 rows from club\.csv \(4\), phone\.csv \(4\), fees\.xlsx \(4\); 2 are in all of them/);
  assert.match(said, /Town: Kiel \(club\.csv\), Lübeck \(phone\.csv\)/); assert.match(said, /ben@x\.de: twice in fees\.xlsx; ben@x\.de: Fee: 40 \(fees\.xlsx\), 45\.3 \(fees\.xlsx\)/); assert.match(said, /fees\.xlsx, line 5 has no Mail/);
  assert.match(said, /Perhaps the same with a slip, left apart: dora@x\.de \(club\.csv\) and dorra@x\.de \(phone\.csv\)/); assert.match(said, /Not in club\.csv \(3\)[^.]*emil@x/);
  assert.doesNotMatch(said, /Phone:/); // the same numbers, only written in another way
  const t = rows("All.xlsx"); assert.deepEqual(t[0], ["Name", "Mail", "Town", "Born", "Phone", "Fee", "In", "Does not fit"]);
  assert.deepEqual(t.find((r) => r[1] === "anna@x.de").slice(0, 7), ["Anna Weber", "anna@x.de", "Kiel", "1990-05-03", "0431 123456", "1.799", "club.csv, phone.csv, fees.xlsx"]);
});

test("another file can be the one that counts", () => {
  assert.match(run({ to: "~/All.xlsx", files, key: ["Mail"], right: 2 }), /phone\.csv counts/); const t = rows("All.xlsx"), anna = t.find((r) => /^anna@/i.test(r[1]));
  assert.deepEqual([t[0][0], anna[2], anna[3]], ["Name", "Lübeck", "1990-05-03"]);
});

test("what is missing in the call is said with the names that are there", () => {
  assert.match(run({ to: "~/N.xlsx", files, key: ["Number"] }), /^error: there is no column “Number”, only Name, Mail/);
  assert.match(run({ to: "~/N.xlsx", files: [files[0], { from: "~/phone.csv" }], key: ["Mail"] }), /^error: phone\.csv has no “Mail”: say with columns which of Full name, E-Mail/);
  assert.match(run({ to: "~/N.xlsx", files: [files[0]], key: ["Mail"] }), /^error: files needs at least two/); assert.match(run({ to: "~/N.xlsx", files: [files[0], { from: "~/none.csv" }], key: ["Mail"] }), /^error: file not found/);
});

test("which keys are the same, and which only may be", () => {
  assert.equal(keyOf("Müller,  Zoë"), "zoe muller"); assert.equal(keyOf("STRASSE"), keyOf("Straße"));
  assert.deepEqual([["anna weber", "weber anna"], ["anna weber", "ana weber"], ["haus 12", "haus 13"], ["ben", "bea"], ["anna weber", "emil frey"]].map(([a, b]) => perhapsSame(a, b)), [true, true, false, false, false]);
});

test("a number from an Excel file is never read as thousands", () => {
  runMakeTable({ to: "~/fuel.xlsx", rows: [["Day", "Price"], ["Mon", 1.799]] }, { home }); run({ from: "~/fuel.xlsx", to: "~/fuel2.xlsx", columns: [{ name: "Price", from: "Price", as: "number" }] });
  assert.deepEqual(rows("fuel2.xlsx"), [["Price"], ["1.799"]]);
});

test("a name in one column here and in two there is joined, and the sum of a merged list is there", () => {
  runMakeTable({ to: "~/one.csv", rows: [["Name", "Fee"], ["Anna Weber", 20], ["Ben Koch", 35]] }, { home }); runMakeTable({ to: "~/two.csv", rows: [["Surname", "First", "Plot"], ["Weber", "Anna", 1], ["Koch", "Ben", 2]] }, { home });
  const said = run({ to: "~/both.xlsx", files: [{ from: "~/one.csv" }, { from: "~/two.csv", columns: { Name: ["First", "Surname"] } }], key: ["Name"], sum: { of: "Fee" } });
  assert.match(said, /2 are in all of them/); assert.match(said, /all 55/); assert.deepEqual(rows("both.xlsx")[1].slice(0, 3), ["Anna Weber", "20", "1"]);
  assert.match(run({ to: "~/both2.xlsx", files: [{ from: "~/one.csv" }, { from: "~/two.csv", columns: { Name: ["First", "Last"] } }], key: ["Name"] }), /^error: two\.csv has no column “Last”/);
});
