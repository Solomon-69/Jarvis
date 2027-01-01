import { test } from "node:test";
import assert from "node:assert/strict";
import { fromToday, loose } from "../src/agent/routine-names.js";
import { keyOf, unwaited } from "../src/agent/routines.js";

const same = (a, b) => { const x = loose(keyOf(a)); return x !== null && x === loose(keyOf(b)); };
test("other words for the same job, and near neighbours that are another job", () => {
  const mars = "In Safari open the Mars page on Wikipedia and go to the section Atmosphere";
  for (const s of ["Open the Mars page on Wikipedia in Safari and go to the section Atmosphere", "In Safari please open the Mars page on Wikipedia and go to the Atmosphere section", "Open the, um, Mars page on Wikipedia in Safari and jump to the section Atmosphere"]) assert.ok(same(mars, s), s);
  for (const s of ["In Safari open the Venus page on Wikipedia and go to the section Atmosphere", "In Safari open the Mars page on Wikipedia and go to the section Geology"]) assert.ok(!same(mars, s), s);
  assert.ok(!same("Show my Documents folder as a gallery sorted by date", "Show my Documents folder as a list sorted by date"));
});
test("where the order matters only the same sentence counts", () => {
  for (const s of ["Put Notes left and Safari right", "Move the file Budget from Desktop to Documents", "Rename Plans to Ideas", "Open Notes then close Safari"]) assert.equal(loose(keyOf(s)), null, s);
  assert.equal(loose("open safari"), null);
});
test("steps that count from today are not kept", () => {
  assert.ok(fromToday([["act", { app: "Calendar", steps: [{ menu: "View > Go to Today" }, { key: "cmd+right", repeat: 2 }] }]]));
  assert.ok(!fromToday([["act", { app: "Finder", steps: [{ menu: "View > as Gallery" }] }]]));
});
test("an opened page is not waited for twice, other waits stay", () => {
  const wait = { wait: { ax_contains: "Atmosphere" } }, url = { open: "https://en.wikipedia.org/wiki/Mars#Atmosphere" };
  assert.deepEqual(unwaited([["act", { app: "Safari", steps: [url, wait] }]])[0][1].steps, [url]);
  for (const steps of [[url, wait, { click: "Jobs" }], [{ open: "Notes" }, wait]]) assert.equal(unwaited([["act", { steps }]])[0][1].steps.length, steps.length);
});
