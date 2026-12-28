// look-up/brief.js: each line of a page once, under every fact it answers; both of two different figures stay.
import assert from "node:assert/strict";
import { test } from "node:test";
import { brief, linesOf } from "../src/agent/look-up/brief.js";
import { placesOn } from "../src/agent/look-up/facts.js";

test("a price for both facts is said once, and what only one of them has stands by itself", () => {
  const both = "Adult (13+): from €22.50 | Child (4–12): from €10.50";
  assert.deepEqual(brief(["adult price", "child price"], [both, `${both} | Under 4: free`]), ["   adult price, child price: Adult (13+): from €22.50 | Child (4–12): from €10.50", "   child price: Under 4: free"]);
});
test("two different figures both stay", () => {
  assert.deepEqual(linesOf("Adult €17.50 | Adult €19.00"), ["Adult €17.50", "Adult €19.00"]);
});
test("a line that was said with the next one is not said twice", () => {
  assert.deepEqual(linesOf("Tickets: Regular: €15.40 | Regular: €15.40: Kids: free | Kids: free"), ["Tickets: Regular: €15.40", "Kids: free"]);
  assert.deepEqual(linesOf("Adult: €8 | Adult: €8: Reduced: €4"), ["Adult: €8", "Reduced: €4"]);
});
test("marks of the search page and a seller's rating go, the words around them stay", () => {
  assert.deepEqual(linesOf("Open from [Début de la mise en surbrillance] 10:00 to 18:00 [Fin de la mise en surbrillance] (last entry 17:00) | À partir de 18,74 $US · 4,5(3 398)"), ["Open from 10:00 to 18:00 (last entry 17:00)"]);
  assert.deepEqual(linesOf("Ages 6 [school groups] pay £4"), ["Ages 6 [school groups] pay £4"]);
});
test("weekdays with the same hours are one line, another day stays by itself", () => {
  assert.deepEqual(brief(["hours"], ["Monday: 10:00 - 18:00 | Tuesday: 10:00 - 18:00 | Sunday: 12:00 - 17:00 | Friday: closed"]), ["   hours: Monday, Tuesday: 10:00 - 18:00 | Sunday: 12:00 - 17:00 | Friday: closed"]);
});
test("nothing found says nothing", () => { assert.deepEqual(brief(["a", "b"], [null, null]), []); });
test("a date is no opening time, and millions are no ticket", () => {
  assert.equal(placesOn("Opening hours of the Christmas market\n09.11.2026", "opening hours in May"), null);
  assert.match(placesOn("Opening hours\nMay: 10.00 to 18.00", "opening hours in May"), /10\.00 to 18\.00/);
  assert.equal(placesOn("The new house cost 3.5 million euros, ticket money paid for it", "ticket price adult"), null);
  assert.match(placesOn("It cost 3.5 million euros to build", "construction cost"), /3\.5 million/);
});
