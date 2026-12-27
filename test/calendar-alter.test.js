import { test } from "node:test";
import assert from "node:assert/strict";
import { choose } from "../src/agent/native-tools/calendar-alter.js";
import { occurrences } from "../src/agent/native-tools/calendar-days.js";

const at = (y, m, d, h = 0, min = 0) => +new Date(y, m - 1, d, h, min), HOUR = 3_600_000;
const gym = { id: "g", start: at(2027, 3, 1, 18), long: HOUR, rule: "FREQ=WEEKLY", skip: [], day: false }; // Mondays from 1 March
const talk = (d) => ({ id: `t${d}`, start: at(2027, 3, d, 9), long: HOUR, rule: "", skip: [], day: false });

test("“cancel Monday's gym” means that Monday, also of a series that began earlier", () => {
  const { picks } = choose([gym], { title: "Gym", from: "2027-03-15" });
  assert.deepEqual(picks.map((p) => [p.whole, p.days]), [[false, [at(2027, 3, 15, 18)]]]);
  assert.equal(choose([gym], { title: "Gym", from: "2027-03-15", all: true }).picks[0].whole, true);
});

test("without a day a repeating entry is not guessed at; one that is there once is", () => {
  assert.match(choose([gym], { title: "Gym" }, new Date(2027, 2, 2)).error, /more than 8 times: Mon 2027-03-08 18:00 \(repeats\)/);
  assert.equal(choose([talk(9)], { title: "Talk" }, new Date(2027, 2, 2)).picks[0].whole, true);
  assert.match(choose([talk(9), talk(11)], { title: "Talk" }, new Date(2027, 2, 2)).error, /there 2 times: Tue 2027-03-09 09:00, Thu 2027-03-11 09:00/);
  assert.equal(choose([talk(9), talk(11)], { title: "Talk", from: "2027-03-11" }).picks[0].hit.id, "t11");
  assert.match(choose([talk(9)], { title: "Talk", from: "2027-05-01" }).error, /no event called “Talk” from Sat 2027-05-01 on/);
});

test("the second Tuesday, the last Friday, the 1st and 15th, the first weekday of the month", () => {
  const days = (text, start) => occurrences({ start, long: HOUR, text }, at(2027, 4, 1), at(2027, 6, 1)).map((x) => new Date(x).toDateString().slice(4, 10));
  assert.deepEqual(days("FREQ=MONTHLY;BYDAY=2TU", at(2027, 3, 9, 9)), ["Apr 13", "May 11"]);
  assert.deepEqual(days("FREQ=MONTHLY;BYDAY=-1FR", at(2027, 3, 26, 9)), ["Apr 30", "May 28"]);
  assert.deepEqual(days("FREQ=MONTHLY;BYMONTHDAY=1,15", at(2027, 3, 1, 9)), ["Apr 01", "Apr 15", "May 01", "May 15"]);
  assert.deepEqual(days("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=1", at(2027, 3, 1, 9)), ["Apr 01", "May 03"]);
});
