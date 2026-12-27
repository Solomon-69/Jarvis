import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "routines-"));
process.env.OPENSKYDIVE_LOG_DIR = dir;
process.env.OPENSKYDIVE_ROUTINES = "1";
const { byName, forgetRoutines, keep, keyOf, mayKeep, note, replay, reloadRoutines, routineFor } = await import("../src/agent/routines.js");

const run = (instruction, more = {}) => ({ instruction, said: [instruction], stats: { started: Date.now() }, rt: { cfg: {} }, ...more });
const TREE = "Window: \"Doc\", App: Preview.\n0 standard window Doc\n\t1 button Rotate\n\t2 button Zoom\n\t3 button Zoom\n";

test("the same request in other clothes has one key", () => {
  assert.equal(keyOf("Jarvis, please rotate this page."), keyOf("rotate this page"));
  assert.notEqual(keyOf("rotate this page"), keyOf("rotate every page"));
});

test("questions, news, and what sends, buys or deletes are never kept", () => {
  for (const w of ["show what opens at login", "what is on my screen", "open the latest invoice", "send it to anna", "delete the old notes", "buy the blue one", "weather in paris", "email me the top headline"]) assert.equal(mayKeep(keyOf(w)), false, w);
  for (const w of ["rotate this page", "make a three column table in pages", "new pages document"]) assert.equal(mayKeep(keyOf(w)), true, w);
});

test("an element is kept by its name, and only when one thing has that name", () => {
  assert.deepEqual(byName({ click: 1 }, TREE), { click: "Rotate" });
  assert.equal(byName({ click: 2 }, TREE), null);
  assert.equal(byName({ click: [10, 20] }, TREE), null);
  assert.equal(byName({ click: 1 }, null), null);
  assert.deepEqual(byName({ menu: "Tools > Rotate Right" }, null), { menu: "Tools > Rotate Right" });
});

test("a job that worked is kept, and the words find it again after a restart", () => {
  forgetRoutines();
  const r = run("Rotate this page");
  r.trail = { calls: [], looked: false, spoiled: "", front: "com.apple.Preview" };
  note(r, "observe", { app: "Preview" }, {}, null);
  note(r, "act", { app: "Preview", steps: [{ press: 1 }], say: "Rotated." }, {}, TREE);
  assert.equal(keep(r, "Rotated."), null, "right once is no proof");
  assert.equal(keep(r, "Rotated; a pop-up is still waiting for you").answer, "Rotated.");
  reloadRoutines();
  assert.deepEqual(routineFor("please rotate this page", "com.apple.Preview").calls, [["act", { app: "Preview", steps: [{ click: "Rotate" }] }]]);
  assert.equal(routineFor("rotate this page", "com.apple.Safari"), null, "it points at another app now");
  assert.match(readFileSync(join(dir, "routines.json"), "utf8"), /rotate this page/);
});

test("what was read and then typed, a failed step and an answer with new numbers are not kept", () => {
  forgetRoutines();
  const made = (f, words = "put the tower in a file", answer = "Done.") => { const r = run(words); r.trail = { calls: [], looked: false, spoiled: "", front: null }; f(r); keep(r, answer); return keep(r, answer); };
  assert.equal(made((r) => { note(r, "observe", {}, {}, null); note(r, "act", { steps: [{ type: "330 m" }] }, {}, null); }), null);
  assert.equal(made((r) => note(r, "act", { steps: [{ key: "cmd+n" }] }, { isError: true }, null)), null);
  assert.equal(made((r) => note(r, "act", { steps: [{ key: "cmd+n" }] }, {}, null), "count the open windows", "There are 7."), null);
  assert.equal(made((r) => note(r, "act", { steps: [{ open: "Notes" }, { click: 1 }] }, {}, TREE)), null, "a number after another app was opened");
  const table = { action: "create_table", rows: [["Glass", "240.00"]] };
  assert.equal(made((r) => { note(r, "files", { action: "read", path: "costs.txt" }, {}, null); note(r, "numbers", table, {}, null); }), null, "the file may say something else tomorrow");
  assert.equal(made((r) => note(r, "act", { steps: [{ type: "The sea is wide and blue and nobody knows how deep it goes down there" }] }, {}, null), "write a poem"), null, "a poem is a new one each time");
  assert.equal(made((r) => note(r, "act", { steps: [{ key: "cmd+n" }] }, {}, null), "click support", "There was no Support link, so I opened the help page."), null);
  assert.equal(made((r) => { r.context = { suite: "Call it Jarvis Test." }; note(r, "act", { steps: [{ key: "cmd+n" }] }, {}, null); }), null, "a test run");
  assert.ok(made((r) => note(r, "pages", { action: "write_document", text: "milk" }, {}, null), "new pages document saying milk"));
});

test("saved steps that fail twice are forgotten, and the agent is told what was tried", async () => {
  forgetRoutines();
  const first = run("make the grid blue"); first.trail = { calls: [], looked: false, spoiled: "", front: null };
  note(first, "textedit", { action: "write", text: "make the grid blue" }, {}, null);
  keep(first, "Done."); assert.ok(keep(first, "Done."));
  const again = () => run("make the grid blue", { context: {}, execute: async () => ({ content: [{ type: "text", text: "error: no such window" }], isError: true }) });
  const a = again();
  assert.equal(await replay(a), false);
  assert.match(a.context.tried, /no such window/);
  assert.ok(routineFor("make the grid blue"));
  assert.equal(await replay(again()), false);
  assert.equal(routineFor("make the grid blue"), null);
});

test("a saved job runs again and answers without the agent", async () => {
  forgetRoutines();
  const first = run("make the grid blue"); first.trail = { calls: [], looked: false, spoiled: "", front: null };
  note(first, "mac", { do: "sound", to: "blue" }, {}, null);
  keep(first, "The grid is blue."); keep(first, "The grid is blue.");
  let said = null;
  const r = run("Make the grid blue, please", { execute: async () => ({ content: [{ type: "text", text: "ok: written" }] }), finish: (ok, t) => { said = [ok, t]; } });
  assert.equal(await replay(r), true);
  assert.deepEqual(said, [true, "The grid is blue."]);
});
