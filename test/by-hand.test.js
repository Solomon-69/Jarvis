// Jobs done by hand before a script is tried (src/fast/by-hand.js), with a fake run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { byHand } from "../src/fast/by-hand.js";
import { icsEvent } from "../src/agent/native-tools/calendar.js";
import { judgeType } from "../src/rules/judge.js";

const mac = { skip: process.platform !== "darwin" };
function fake({ fail = -1, screen = "" } = {}) {
  const calls = [];
  return { calls, rt: { log() {}, engine: { x: { ax: async () => screen } } },
    execute: async (name, args) => {
      calls.push([name, args]);
      const n = calls.filter(([c]) => c === "act").length - 1;
      return { content: [{ type: "text", text: name === "act" ? JSON.stringify({ state: screen, events: [], ...(n === fail && { failed: { i: 0, error: "no such menu" } }) }) : "ok" }] };
    } };
}

test("a note, a text, a table and an event are made without a script", mac, async () => {
  const note = fake({ screen: "1 text area Value: Milk" });
  assert.match((await byHand(note, "new_note", { text: "Milk\neggs" })).text, /^ok: a new note says “Milk/);
  assert.deepEqual(note.calls.flatMap(([n, a]) => (n === "act" && a.steps) || [a]), [{ app: "Notes" }, { menu: "File > New Note" }, { type: "Milk" }, { key: "return" }, { key: "cmd+shift+b" }, { type: "eggs" }]); // the title, then plain text
  const table = fake({ screen: "0 standard window Trip, ID: _NS:76" });
  assert.match((await byHand(table, "numbers", { action: "create_table", title: "Trip", rows: [["Who", "Cost"], ["Ann, Ben", 3]] })).text, /“Trip” with a 2x2 table/);
  const file = table.calls[0][1].file;
  assert.equal(basename(file), "Trip.csv");
  assert.equal(readFileSync(file, "utf8"), 'Who,Cost\n"Ann, Ben",3');
  const day = fake({ screen: "0 window\n\t3 pop up button Home\n\t4 button Cancel\n\t5 button OK" });
  assert.match((await byHand(day, "calendar", { action: "add", title: "Dentist", start: "2027-01-05 14:30", calendar: "Work" })).text, /^ok: added “Dentist”/);
  assert.deepEqual(day.calls.at(-1)[1].steps, [{ click: 3, option: "Work" }, { click: 5 }]);
});

test("what a hand cannot do, or could not begin, goes to the tool; a job half done is not begun again", mac, async () => {
  assert.equal(await byHand(fake(), "calendar", { action: "list", from: "2027-01-05" }), null);
  assert.equal(await byHand(fake(), "numbers", { action: "edit_table", sort_by: "Cost" }), null);
  assert.equal(await byHand(fake(), "reminders", { action: "add", title: "x" }), null);
  assert.equal(await byHand(fake({ fail: 0 }), "new_note", { text: "x" }), null);
});

test("an event file says what was asked", () => {
  const { ics } = icsEvent({ title: "Lunch; Ann", start: "2027-01-05", end: "2027-01-06", alert_minutes: 60, location: "Café, Paris" }, "id-1");
  for (const line of ["DTSTART;VALUE=DATE:20270105", "DTEND;VALUE=DATE:20270107", "SUMMARY:Lunch\\; Ann", "LOCATION:Café\\, Paris", "TRIGGER:-PT60M"]) assert.ok(ics.split("\r\n").includes(line), line);
  assert.throws(() => icsEvent({ title: "x", start: "tomorrow" }), /not a date/);
  assert.throws(() => icsEvent({ title: "x", start: "2027-01-05 14:00", end: "2027-01-05 13:00" }), /after start/);
});

test("text goes only into a note that is still empty", () => {
  const at = (empty) => judgeType("x", { bundle_id: "com.apple.Notes", role: "AXTextArea", empty }, ["make a note"], "Notes")?.rule ?? null;
  assert.deepEqual([at(true), at(false)], [null, "note"]);
});

test("a new note by hand gets all its lines, past the rule that guards the person's own notes", mac, async () => {
  let there = "";
  const run = fake(), before = run.execute;
  run.execute = async (name, args) => {
    for (const { type } of (name === "act" && args.steps) || []) {
      if (!type) continue;
      const no = judgeType(type, { bundle_id: "com.apple.Notes", role: "AXTextArea", empty: !there, starts: there }, ["make a note"], "Notes");
      assert.equal(no, null, `“${type}” into “${there}”`);
      there += `${type}\n`;
    }
    return before(name, args);
  };
  await byHand(run, "new_note", { text: "Groceries by hand\napples 3\npears 5" });
  assert.equal(there, "Groceries by hand\napples 3\npears 5\n");
});

test("an event counts as added only when Calendar's box has closed", mac, async () => {
  const box = { id: "1", app: "com.apple.iCal", title: "Add event", text: "Please select a destination calendar:", buttons: ["Cancel", "OK"] };
  const said = async (result) => {
    const run = fake(), pressed = [];
    Object.assign(run.rt.engine.x, { popups: async () => [box], popupPress: async (_a, p, b) => { pressed.push([p.id, b]); return { result }; } });
    const { text } = await byHand(run, "calendar", { action: "add", title: "Survey", start: "2027-03-14 15:00", end: "2027-03-14 15:45" });
    assert.deepEqual(pressed, [["1", "OK"]]);
    return text;
  };
  assert.match(await said("closed"), /^ok: added/);
  assert.match(await said("open"), /^error: .*not added yet/);
});

test("a repeating event keeps its hour, ends on its last day and leaves days out", () => {
  const { ics, said } = icsEvent({ title: "Pump", start: "2027-05-03 07:00", repeat: "day", until: "2027-05-06", except: ["2027-05-05"] });
  assert.match(ics, /DTSTART:20270503T070000\r\n/);
  assert.match(ics, /RRULE:FREQ=DAILY;UNTIL=20270506T235959\r\nEXDATE:20270505T070000\r\n/);
  assert.match(said, /every day until .*2027-05-06, not on .*2027-05-05/);
  assert.throws(() => icsEvent({ title: "Pump", start: "2027-05-03 07:00", repeat: "hour" }), /repeat must be/);
  assert.doesNotMatch(icsEvent({ title: "Pump", start: "2027-05-03 07:00" }).ics, /RRULE/);
});

test("a table is only made when Numbers shows it: its box is cancelled and the file opened again, and without a window it says so", mac, async () => {
  const rows = [["Who", "Cost"], ["Ann", 3]], box = "0 standard window ID: _NS:11\n\t42 button Cancel, ID: _NS:12\n\t43 button Create, ID: _NS:33";
  const blocked = fake(); let opened = 0; const run0 = blocked.execute;
  blocked.execute = async (name, args) => { if (name === "open_app") opened++; return run0(name, args); };
  blocked.rt.engine.x.ax = async () => (opened < 2 ? box : "0 standard window Trip");
  assert.match((await byHand(blocked, "numbers", { action: "create_table", title: "Trip", rows })).text, /^ok: created/);
  assert.equal(opened, 2); assert.deepEqual(blocked.calls.find(([n]) => n === "act")[1].steps, [{ click: 42 }]);
  assert.match((await byHand(fake(), "numbers", { action: "create_table", title: "Trip", rows })).text, /^error: .*NOT there/);
});
