import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { planHint, runMakePlan } from "../src/agent/native-tools/make-plan.js";
import { officeSheets } from "../src/agent/native-tools/office-text.js";
import { broken } from "../src/plans/check.js";
import { fits, modelOf, valuesOf } from "../src/plans/model.js";
import { solve } from "../src/plans/solve.js";

const classes = ["5A", "5B", "6A", "6B"], fifth = ["5A", "5B"], sixth = ["6A", "6B"];
const school = {
  slots: { Day: ["Mon", "Tue", "Wed", "Thu", "Fri"], Lesson: [1, 2, 3, 4, 5], Room: ["Room 1", "Room 2", "Room 3", "Lab", "Gym"] },
  put: [{ Class: fifth, Subject: "Maths", Teacher: "Weber", times: 4 }, { Class: sixth, Subject: "Maths", Teacher: "Ito", times: 4 }, { Class: classes, Subject: "English", Teacher: "Novak", times: 4 }, { Class: classes, Subject: "German", Teacher: "Okoye", times: 3 },
    { Class: fifth, Subject: "Science", Teacher: "Silva", times: 2 }, { Class: sixth, Subject: "Science", Teacher: "Ito", times: 2 }, { Class: classes, Subject: "Music", Teacher: "Silva" }, { Class: classes, Subject: "Sport", Teacher: "Brandt", times: 2 }],
  rules: [{ each: "Teacher", in: ["Day", "Lesson"], most: 1 }, { each: "Class", in: ["Day", "Lesson"], most: 1 }, { if: { Subject: "Science" }, only: { Room: "Lab" } }, { if: { Subject: "Sport" }, only: { Room: "Gym" } }, { unless: { Subject: ["Science", "Sport"] }, never: { Room: ["Lab", "Gym"] } },
    { each: ["Class", "Subject"], in: "Day", most: 1 }, { if: { Teacher: "Silva" }, never: { Day: "Fri" } }, { if: { Subject: "Sport" }, never: { Lesson: 1 } }],
  show: { sheets: "Class", rows: "Lesson", columns: "Day", cell: "{Subject}, {Teacher}, {Room}" },
};
const people = ["Amira", "Ben", "Clara", "Deniz", "Elif", "Finn", "Greta", "Hugo", "Ines"];
const hut = { slots: { Date: "2027-02-01..2027-02-28", Shift: ["early", "late", "night"] }, put: [{ Person: people, times: [9, 10] }],
  rules: [{ each: "Person", in: "Date", most: 1 }, { each: "Person", by: "Date", after: { Shift: "night" }, never: { Shift: ["night", "early"] } }, { each: "Person", by: "Date", free: "weekend", least: 1 }] };
const place = () => { const home = mkdtempSync(join(tmpdir(), "plan-")); return { home, file: join(home, "plans.json"), to: join(home, "Plan.xlsx") }; };

test("a school week for four classes, and a teacher who can only come in the mornings: every rule kept, little moved", async () => {
  const p = place(), one = await runMakePlan({ to: p.to, ...school }, p); assert.match(one.text, /^ok: made .*64 placed; every rule was counted again/s);
  const sheets = officeSheets(p.to); assert.deepEqual(sheets.map((s) => s.name), classes); assert.equal(sheets[0].grid[0].length, 6);
  const two = await runMakePlan({ to: p.to, change: { rules: [{ if: { Teacher: "Ito" }, only: { Lesson: [1, 2, 3] } }] } }, p); assert.match(two.text, /9 rules/);
  assert.ok(Number(/(\d+) changed/.exec(two.text)[1]) <= 16, two.text);
  for (const s of officeSheets(p.to)) for (const r of s.grid.slice(4)) assert.ok(!r.join(" ").includes("Ito"), "no Ito in the afternoon");
});

test("a duty plan over dates, counted here by hand", async () => {
  const p = place(), r = await runMakePlan({ to: p.to, ...hut, show: { rows: "Date", columns: "Shift", cell: "{Person}" } }, p); assert.match(r.text, /^ok/);
  const days = officeSheets(p.to)[0].grid.slice(1).map((x) => x.slice(1)), n = {}; assert.equal(days.length, 28);
  days.forEach((d, i) => { assert.equal(new Set(d).size, 3); if (i) { assert.notEqual(d[0], days[i - 1][2]); assert.notEqual(d[2], days[i - 1][2]); } for (const x of d) n[x] = (n[x] ?? 0) + 1; });
  for (const x of people) { assert.ok(n[x] === 9 || n[x] === 10); assert.ok([5, 12, 19, 26].some((s) => !days[s].includes(x) && !days[s + 1].includes(x)), x); }
});

test("seats: together, apart, and a table that is taken away", async () => {
  const p = place(), Guest = Array.from({ length: 20 }, (_, i) => `G${i}`), base = { slots: { Table: [1, 2, 3, 4, 5] }, holds: 5, put: [{ Guest }], rules: [{ together: [["G0", "G1", "G2"], ["G3", "G4"]] }, { apart: [["G5", "G6", "G7"], ["G0", "G3"]] }], show: { columns: "Table", cell: "{Guest}" } };
  assert.match((await runMakePlan({ to: p.to, ...base }, p)).text, /^ok/);
  assert.match((await runMakePlan({ to: p.to, change: { slots: { Table: [1, 2, 3, 4] } } }, p)).text, /^ok/);
  const g = officeSheets(p.to)[0].grid, at = (x) => g.slice(1).map((r) => r.indexOf(x)).find((i) => i >= 0); assert.equal(g[0].length, 4); assert.equal(g[0][0], "Table 1");
  assert.equal(at("G0"), at("G2")); assert.equal(at("G3"), at("G4")); assert.equal(new Set(["G5", "G6", "G7"].map(at)).size, 3); assert.equal(new Set(Guest.map(at)).has(undefined), false);
});

test("everybody against everybody, once a round, and at most two days in a row", async () => {
  const cup = modelOf({ slots: { Round: [1, 2, 3, 4, 5], Pitch: [1, 2, 3] }, put: [{ pairs: ["A", "B", "C", "D", "E", "F"] }], rules: [{ each: "Home|Away", in: "Round", most: 1 }, { if: { "Home|Away": "F" }, never: { Pitch: 1 } }] }), r = await solve(cup);
  assert.equal(r.left, 0); assert.deepEqual(broken(cup, r.plan), []); assert.ok(r.plan.every((x) => cup.places[x.place].Pitch !== "1" || !Object.values(cup.things[x.thing].fields).includes("F")));
  const row = modelOf({ slots: { Day: "2027-03-01..2027-03-09" }, put: [{ P: ["a", "b"], times: [4, 5] }], rules: [{ each: "P", by: "Day", row: 2 }] }), s = await solve(row); assert.deepEqual(broken(row, s.plan), []);
});

test("rules that clash are told and nothing is saved; the checker sees what a plan breaks", async () => {
  const p = place(), r = await runMakePlan({ to: p.to, slots: { Day: ["Mon"], Hour: [1, 2] }, put: [{ P: ["a", "b"] }], rules: [{ unless: { P: "x" }, never: { Hour: 2 } }] }, { ...p, limitMs: 200 });
  assert.match(r.text, /^error: no plan that keeps every rule/); assert.throws(() => officeSheets(p.to));
  const m = modelOf(hut), all = m.places.map((_, i) => ({ thing: 0, place: i })), wrong = broken(m, all).join("\n"); for (const n of [1, 2, 3]) assert.match(wrong, new RegExp(`rule ${n}:`)); assert.match(wrong, /Ben is there 0 times/);
});

test("mistakes in the request are named, and a file of the user's is left alone", async () => {
  const p = place(), run = async (a) => (await runMakePlan({ to: p.to, ...a }, p)).text, s = { slots: { Day: ["Mon"] }, put: [{ P: "a" }] };
  assert.match(await run({ ...s, rules: [{ each: "Teacher", most: 1 }] }), /rule 1: “Teacher” is no field/); assert.match(await run({ ...s, rules: [{ if: { P: "a" } }] }), /rule 1: needs one of/);
  assert.match(await run({ ...s, put: [{ P: ["a", "b"] }] }), /2 things do not fit into 1/); assert.match(await run({ ...s, show: { columns: "Room" } }), /show: there is no/); assert.match(await run({ change: { rules: [] } }), /no plan of mine/);
  writeFileSync(p.to, "theirs"); assert.match(await run(s), /user's/);
});

test("dates fit weekdays and spans; the instructions go along only with such a request", () => {
  assert.equal(valuesOf("2027-02-27..2027-03-02").length, 4); assert.ok(fits("2027-02-06", "weekend")); assert.ok(fits("2027-02-05", "Friday")); assert.ok(!fits("2027-02-05", "Sat")); assert.ok(fits("2027-02-10", "2027-02-08..2027-02-14")); assert.ok(!fits("Room 1", "Room"));
  assert.match(planHint("Make the timetable from School week.txt"), /topic="plan"/); assert.match(planHint("make the duty plan"), /plan/);
  for (const x of ["when does the train to Ulm go", "open the timetable", "make a table of prices", "plan a trip to Rome"]) assert.equal(planHint(x), "", x);
});
