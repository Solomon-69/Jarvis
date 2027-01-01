import { test } from "node:test";
import assert from "node:assert/strict";
import { dayPlan, hourInDigits } from "../src/agent/instant-day.js";
import { dateInWords } from "../src/agent/instant.js";

const now = new Date(2027, 0, 1, 10, 0);
test("an hour said in words is an hour", () => {
  for (const [a, b] of [["tomorrow at nine", "tomorrow at 9"], ["at half past nine", "at 9:30"], ["at quarter to one", "at 12:45"], ["at a quarter past 5", "at 5:15"], ["at nine thirty on friday", "at 9:30 on friday"], ["at five o'clock", "at 5"], ["look at one of them", "look at one of them"], ["at seven shops", "at seven shops"]]) assert.equal(hourInDigits(a), b);
  assert.deepEqual(dayPlan("add a reminder to buy stamps tomorrow at nine", now)[0].args, { action: "add", title: "buy stamps", due_date: "2027-01-02", due_time: "09:00" });
});
test("a reminder is said the way a person says it", () => {
  assert.equal(dateInWords('added reminder "buy stamps" due 2027-01-02 09:00 in list "Inbox", the default list'), "Added the reminder “buy stamps” for Saturday 2 January at 9:00");
  assert.equal(dateInWords('added reminder "buy stamps" in list "Inbox"'), "Added the reminder “buy stamps”");
});
