import test from "node:test";
import assert from "node:assert/strict";
import { ordinal, spoken, written, year } from "../src/agent/said.js";

const same = (f, pairs) => { for (const [a, b] of pairs) assert.equal(f(a), b); };

test("a date is written the way it is said", () => {
  same(written, [["It is Tuesday 29 December.", "It is Tuesday 29th December."], ["December 29, 2026", "29th December 2026"], ["on 1 Jan 2027", "on 1st January 2027"],
    ["from 2 to 3 March", "from 2nd to 3rd March"], ["11 May", "11th May"], ["It is the 29th December", "It is the 29th December"], ["22 Dec at 15:00", "22nd December at 15:00"]]);
});
test("what is no date stays", () => {
  same(written, [["May 5 people come?", "May 5 people come?"], ["report-29 December-x.pdf", "report-29 December-x.pdf"], ["40 March hares", "40 March hares"], ["1.29 December", "1.29 December"], ["Le 29 décembre", "Le 29 décembre"], ["file 12 Dec.pdf", "file 12 Dec.pdf"]]);
});
test("ordinals and years", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "31st"]);
  assert.deepEqual([1900, 1905, 1987, 2000, 2005, 2026].map(year), ["nineteen hundred", "nineteen oh five", "nineteen eighty-seven", "two thousand", "two thousand and five", "twenty twenty-six"]);
});
test("the voice says times, prices, units, years and phone numbers", () => {
  same(spoken, [["At 15:30.", "At 3:30 pm."], ["At 09:05", "At 9 oh 5 am"], ["at 12:00", "at noon"], ["at 3:00 pm", "at 3 pm"], ["It costs €12.50.", "It costs 12 euros 50."], ["$1", "1 dollar"], ["£0.99", "99 pence"],
    ["$3 million", "3 million dollars"], ["12,50 €", "12 euros 50"], ["$1,299, today", "1,299 dollars, today"], ["5 km away", "5 kilometres away"], ["1 kg", "1 kilo"], ["9°C", "9 degrees"], ["-3 °C", "minus 3 degrees"], ["80%", "80 per cent"],
    ["built in 1987", "built in nineteen eighty-seven"], ["29 December 2026", "29th December twenty twenty-six"], ["Call 06 12 34 56 78", "Call 0 6, 1 2, 3 4, 5 6, 7 8"], ["+33 6 12 34 56 78", "plus 3 3, 6, 1 2, 3 4, 5 6, 7 8"]]);
});
test("plain numbers stay", () => {
  same(spoken, [["I sorted 2026 files.", "I sorted 2026 files."], ["a list of 1500 words", "a list of 1500 words"], ["2 of 3 are done", "2 of 3 are done"], ["version 1.9", "version 1.9"], ["10:15:30 left", "10:15:30 left"]]);
});

test("forms made for the eye are said as people say them", () => {
  for (const [a, b] of [["It is on 2026-12-30.", "It is on 30th December twenty twenty-six."], ["due 21/12/2026", "due 21st December twenty twenty-six"], ["On 3/4/2026", "On 3/4/2026"], ["24,350 points in 3:40 min", "24,350 points in 3 minutes 40"],
    ["Open 9:00–17:30, Mon–Fri.", "Open 9 am to 5:30 pm, Monday to Friday."], ["1.299,50 € in France", "1,299 euros 50 in France"], ["The score was 3:2", "The score was 3:2"], ["file 2026-12-30-notes", "file 2026-12-30-notes"]]) assert.equal(spoken(a), b);
});
