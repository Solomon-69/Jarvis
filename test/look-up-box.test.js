import test from "node:test";
import assert from "node:assert/strict";
import { place, placesOn } from "../src/agent/look-up/facts.js";

const CARS = "Iceland has a high level of car ownership per capita, with a car for every 1.5 inhabitants; it is the main form of transport.";
const PAGE = ["Iceland", "Area", "• Total\t103,125 km2 (39,817 sq mi) (106th)", "• Water (%)\t2.07", "Population", "• 2026 census\t394,324[6] (172nd)", "• Density\t3.82/km2 (9.9/sq mi) (238th)", "Currency\tIcelandic króna (ISK)", "Capital", "and largest city\tReykjavík", CARS].join("\n");

test("the figure under the asked word in the box comes before a sentence that only mentions it", () => {
  assert.match(place(PAGE, "Iceland", "population"), /^Population, 2026 census: 394,324/);
  assert.match(placesOn(PAGE, "population"), /^Population, 2026 census: 394,324/);
  assert.match(place(PAGE, "Iceland", "area"), /^Area, Total: 103,125 km2/);
  assert.match(place(PAGE, "Iceland", "currency"), /^Currency: Icelandic króna/);
  assert.match(place(PAGE, "Iceland", "capital"), /Reykjavík/);
});

test("the density is told only when it is asked for", () => {
  assert.doesNotMatch(place(PAGE, "Iceland", "population"), /3\.82/);
  assert.match(place(PAGE, "Iceland", "population density"), /3\.82/);
});

test("a year below the word, a value on the next line, rows without a mark, values below an empty cell", () => {
  assert.match(place("Lyon\nPopulation\n (2025)[4]\n\t518,921\n• Rank\t3rd in France", "Lyon", "population"), /^Population \(2025\): 518,921/);
  assert.match(place("Tower\nHeight\nArchitectural\t300 m (984 ft)[2]\nTip\t330 m (1,083 ft)\nTechnical details\nFloor count\t4", "Tower", "height"), /Tip: 330 m/);
  assert.match(place("Stadium\nCapacity\t\n62,652 (current)[2]\n105,000 (expected)\nExecutive suites", "Stadium", "capacity"), /62,652 \(current\) \| Capacity: 105,000/);
});

test("a page without a box is read as before, and a decimal is no number of people", () => {
  assert.equal(place(CARS, "Iceland", "population"), null);
  assert.match(place("Tartu had a population of 97,304 in 2025.", "Tartu", "population"), /97,304/);
});
