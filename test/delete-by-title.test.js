import { test } from "node:test";
import assert from "node:assert/strict";
import { runReminders } from "../src/agent/native-tools/reminders.js";
import { runNotesFind } from "../src/agent/native-tools/notes-find.js";

test("a reminder is deleted by its whole title, several only when all are meant", async () => {
  const go = async (out, args) => { let script = ""; const r = await runReminders({ action: "delete", title: "buy stamps", ...args }, { run: async (_, a) => { script = a.join(" "); return out; } }); return [r.text, script]; };
  assert.equal((await go("left 0 of 1"))[0], 'ok: deleted the reminder "buy stamps"');
  assert.match((await go("no 2"))[0], /^error: 2 open reminders .* nothing was deleted/);
  assert.match((await go("no 0"))[0], /^error: no open reminder/);
  const [text, script] = await go("left 0 of 2", { all: true });
  assert.equal(text, 'ok: deleted 2 reminders called "buy stamps"'); assert.match(script, /name is "buy stamps"/); assert.doesNotMatch(script, /name contains/);
  const dated = await go("left 0 of 1", { due_date: "2027-01-02", due_time: "10:00" });
  assert.match(dated[0], /for 2027-01-02$/); assert.match(dated[1], /\(day of d\) is 2\).*\(time of d\) is 36000/);
  assert.match((await runReminders({ action: "delete" })).text, /title is required/);
});
test("notes are deleted by title, all or none", async () => {
  let gone = [];
  const all = [["a", "Lasagne"], ["b", "Museum hours"], ["c", "Museum tickets"]].map(([id, title]) => ({ id, title, text: "", changed: 1, locked: false }));
  const run = async (_, a) => { const s = a.join(" "), del = [...s.matchAll(/delete note id "(.)"/g)]; if (del.length) { gone = del.map((m) => m[1]); return "done"; } return JSON.stringify(all.filter((n) => !gone.includes(n.id))); };
  assert.match((await runNotesFind({ delete: ["Lasagne", "Museum"] }, { run })).text, /^error: 2 notes fit “Museum”.*nothing was deleted/); assert.deepEqual(gone, []);
  assert.match((await runNotesFind({ delete: ["lasagne", "Museum hours"] }, { run })).text, /^ok: deleted “Lasagne”, “Museum hours”/); assert.deepEqual(gone, ["a", "b"]);
});
