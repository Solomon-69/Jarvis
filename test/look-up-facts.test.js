// The words of a page in which a fact stands (src/agent/look-up/facts.js), for facts and pages written in many ways.
import { test } from "node:test";
import assert from "node:assert/strict";
import { place, placesOn } from "../src/agent/look-up/facts.js";
import { LOOKS, MORE_LOOKS } from "./look-up-variations.js";

for (const { name, facts, page, find } of [...LOOKS, ...MORE_LOOKS]) for (const [i, fact] of facts.entries()) test(`${name}: ${fact}${find[i] ? "" : " (not there)"}`, () => {
  const said = place(page, name, fact);
  if (find[i]) assert.match(said ?? "nothing", find[i]); else assert.equal(said, null);
  assert.ok((said ?? "").length <= 262); assert.doesNotMatch(said ?? "", name === "Panama Canal" ? /ZZZ/ : /Panama/);
  if (said) for (const l of said.replaceAll("…", "").split(": ")) assert.ok(page.replace(/\s+/g, " ").includes(l.trim()), "only words of the page");
});

test("prices that start with \"from\" keep the name of the ticket above them, and questions are no prices", () => {
  const said = placesOn("Euromast\nTickets and prices for all our visitors in one list\nEuromast ticket adult\nBuy online & save!\nFROM\n€ 13,50\nEuromast ticket child\nFrom:\n€ 10,00\nCan I cancel my ticket free of charge?", "adult ticket price", 900);
  assert.match(said, /Euromast ticket adult: € 13,50/); assert.match(said, /Euromast ticket child: € 10,00/); assert.doesNotMatch(said, /cancel/);
});

test("a child's own line comes before the family's ticket and the annual pass (Prague Zoo, 29 Dec 2026)", async () => {
  const { placesOn: on } = await import("../src/agent/look-up/facts.js"), pass = "(12 admissions/year – no more than one admission a day)";
  const page = ["ADMISSION PRICES:", `Adults\tCZK 330***** / CZK 300\tCZK 1.800 ${pass}`, `Children (aged 3 to 15 years*)\tCZK 250***** / CZK 200\tCZK 900 ${pass}`, "Students (must show a valid student ID card**)", `CZK 250***** /CZK 200\tCZK 900 ${pass}`,
    "Families (2 adults + 4 children aged 3 to15 years* every other child for a full entrance fee)\tCZK 1.000 / CZK 850", "CZK 4.000 (48 admissions/year - no more than six admissions a day; i.e 2 adults + 4 children from 3 to 15 years, each additional child for a full fee)", "Children under 3 years*\tFree admission"].join("\n");
  for (const f of ["adult and 9 year old child ticket price", "adult and child admission prices", "ticket price for adults and children aged 9"]) { const s = on(page, f, 450); assert.match(s, /Adults CZK 330/, f); assert.match(s, /Children \(aged 3 to 15 years\*\) CZK 250/, f); }
  assert.match(on(page, "family ticket price", 450), /Families .*CZK 1\.000/);
});
