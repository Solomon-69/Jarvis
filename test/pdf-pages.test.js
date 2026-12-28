import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runMore } from "../src/agent/native-tools/files-more.js";
import { pageHtml } from "../src/agent/native-tools/pdf-pages.js";
import { pdfText } from "../src/agent/native-tools/pdf-text.js";

const mac = { skip: process.platform !== "darwin" }, fresh = () => { const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))); mkdirSync(join(home, "Club")); return home; };

test("one letter for everybody in a list, each on its own page, some left out by a limit", mac, async () => {
  const home = fresh(); writeFileSync(join(home, "Club/Donors.csv"), "name;town;amount\nZoë Marsh;Kiel;140,0\nPiet de Vries;Aachen;49,99\nLucía Peña;Köln;50,0\n");
  const ask = { path: "~/Club/Letters.pdf", text: "# Thank you\nDear {name},\n\nyour {amount:0.00} euros from {Town} arrived.\nBest wishes", each: "~/Club/Donors.csv" };
  assert.match((await runMore("write", ask, { home })).text, /^ok: made ~\/Club\/Letters\.pdf, 3 pages, one for each of 3 lines: Zoë Marsh, Piet de Vries, Lucía Peña\. The first says:\n# Thank you\nDear Zoë Marsh/);
  const less = (await runMore("write", { ...ask, without: { amount: "<50" } }, { home })).text; assert.match(less, /^ok: wrote .* 2 pages, one for each of 2 lines \(1 left out\)/);
  const back = await pdfText(join(home, "Club/Letters.pdf")); assert.equal(back.pages, 2); assert.match(back.pageTexts[0], /Dear Zoë Marsh,\s+your 140\.00 euros from Kiel arrived/); assert.match(back.pageTexts[1], /Lucía Peña[^]*50\.00 euros from Köln/);
  assert.match((await runMore("write", { ...ask, text: "Dear {surname}" }, { home })).text, /^error: there is no column “surname”, only name, town, amount/);
});

test("a long text goes on over pages, pages begin where they are asked to, the user's own PDF stays", mac, async () => {
  const home = fresh(), long = "A line of the report that says something. ".repeat(4);
  assert.match((await runMore("write", { path: "~/Club/Report.pdf", pages: [`# One\n${`${long}\n`.repeat(40)}`, "| Tool | Price |\n| Spade | 12 |"] }, { home })).text, /, [4-6] pages; longer than one page: 1 \(/);
  const t = (await pdfText(join(home, "Club/Report.pdf"))).pageTexts; assert.match(t.at(-1), /^Tool (?:Price\s+Spade|Spade Price)\s+12$/); assert.equal((t.join(" ").match(/says something/g) ?? []).length, 160, "nothing is lost between the pages");
  writeFileSync(join(home, "Club/Mine.pdf"), "x"); assert.match((await runMore("write", { path: "~/Club/Mine.pdf", text: "a" }, { home })).text, /is the user's/);
  assert.match(pageHtml("a < b\n\n**now**"), /^<meta charset="utf-8">[^]*<div>a &lt; b<\/div><div><br><\/div><div><b>now<\/b><\/div>/);
});
