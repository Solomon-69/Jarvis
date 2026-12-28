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
