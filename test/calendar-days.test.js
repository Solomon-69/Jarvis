import { test } from "node:test";
import assert from "node:assert/strict";
import { occurrences, rule } from "../src/agent/native-tools/calendar-days.js";

const HOUR = 3_600_000, at = (d, h = 9) => +new Date(2027, 3, d, h), days = (l) => l.map((t) => new Date(t).getDate()), whole = [at(1, 0), at(30, 24)];

test("an event of several days is on each of them", () => {
  assert.deepEqual(days(occurrences({ start: at(14), long: 8 * HOUR, text: "FREQ=DAILY;UNTIL=20270415T235959" }, ...whole)), [14, 15]);
  assert.deepEqual(days(occurrences({ start: at(14), long: 8 * HOUR, text: "FREQ=DAILY;UNTIL=20270415T235959" }, at(15, 0), at(16, 0))), [15]);
});

test("weeks with chosen days, every second week, a number of times, days left out", () => {
  assert.deepEqual(days(occurrences({ start: at(5), long: HOUR, text: "FREQ=WEEKLY;BYDAY=MO,WE" }, ...whole)), [5, 7, 12, 14, 19, 21, 26, 28]);
  assert.deepEqual(days(occurrences({ start: at(6), long: HOUR, text: "FREQ=WEEKLY;INTERVAL=2" }, ...whole)), [6, 20]);
  assert.deepEqual(days(occurrences({ start: at(6), long: HOUR, text: "FREQ=WEEKLY;COUNT=2", skip: [at(13)] }, ...whole)), [6]);
});

test("the 31st comes only in months that have one, and what does not repeat is there once", () => {
  assert.equal(occurrences({ start: +new Date(2027, 0, 31, 9), long: HOUR, text: "FREQ=MONTHLY" }, +new Date(2027, 0, 1), +new Date(2027, 5, 1)).length, 3);
  assert.deepEqual(days(occurrences({ start: at(9), long: HOUR, text: "" }, ...whole)), [9]);
  assert.equal(rule("FREQ=DAILY").until, Infinity);
});
