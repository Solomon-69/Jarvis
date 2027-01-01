import { test } from "node:test";
import assert from "node:assert/strict";
import { settled } from "../src/agent/settled.js";
import { dayPlan } from "../src/agent/instant-day.js";
import { dateInWords } from "../src/agent/instant.js";

const now = new Date(2027, 0, 1, 10, 0);
test("a day taken back after its little word", () => {
  assert.equal(settled("Put a dentist appointment in my calendar for next Tuesday at, no wait, Wednesday at 10."), "Put a dentist appointment in my calendar for Wednesday at 10.");
  assert.equal(settled("Put a dentist appointment in my calendar for next Tuesday at no wait Wednesday at 10."), "Put a dentist appointment in my calendar for Wednesday at 10.");
  assert.equal(settled("wake me at seven on, sorry, eight on Monday"), "wake me at eight on Monday");
});
test("the name of an event is only its name", () => {
  const a = (t) => dayPlan(t, now)?.[0].args;
  assert.deepEqual(a("Put a dentist appointment in my calendar for Wednesday at 10"), { action: "add", title: "Dentist appointment", start: "2027-01-06 10:00" });
  assert.equal(a("add “a day off” tomorrow at 3").title, "A day off");
  assert.equal(a("Put a dentist appointment in my calendar for next Tuesday at 10"), undefined); assert.equal(a("add lunch no wait dinner on friday at 7"), undefined);
});
test("a date is said in words, without the name of the calendar", () => {
  assert.equal(dateInWords("added “Dentist” on Wed 2027-01-06 10:00 to the calendar Calendrier"), "added “Dentist” on Wednesday 6 January at 10:00");
  assert.equal(dateInWords("Safari is open."), "Safari is open.");
});
