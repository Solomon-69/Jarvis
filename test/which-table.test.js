import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseTable, lately, madeTable } from "../src/agent/native-tools/which-table.js";
import { runNumbers } from "../src/agent/native-tools/iwork.js";
import { DelegateRun } from "../src/agent/delegate.js";

test("a table is taken by the name it was given, else by the one made last", () => {
  madeTable("Jarvis Test Sponsors.csv", "", 1000);
  assert.deepEqual(lately(2000).names, ["Jarvis Test Sponsors"]);
  assert.deepEqual(lately(1000 + 3 * 3_600_000).names, []);
  assert.match(chooseTable("Rivers.numbers"), /set want to "Rivers"/);
  assert.match(chooseTable("", { id: "", names: ["Sponsors"] }), /n starts with "Sponsors"[\s\S]*several tables are open, nothing was changed/);
  madeTable("Untitled", "A1", 1000); madeTable("Phones and Weights", "A1", 2000);
  assert.match(chooseTable("Untitled", lately(3000)), /k is "A1"/);
  assert.match(chooseTable("Rivers", lately(3000)), /if false and mine/);
});

test("the answer names the table that was changed, and an unclear one is not touched", async () => {
  const seen = [], run = (out) => async (_bin, args) => { seen.push(args.join("\n")); return out; };
  const ok = await runNumbers({ action: "edit_table", document: "Sponsors", cells: { B4: "30" } }, { run: run("A2|Sponsors\nName\tPounds\nClaire\t30") });
  assert.match(ok.text, /^ok: the table “Sponsors” is now:\nName\tPounds/);
  const no = await runNumbers({ action: "edit_table", cells: { B4: "30" } }, { run: run("error: several tables are open, nothing was changed: “Phones”, “Sponsors”. Give the one you mean as document") });
  assert.match(no.text, /^error: several tables/);
});

test("new words let a short whole job finish, and stop everything else", () => {
  const run = Object.create(DelegateRun.prototype), ctl = new AbortController();
  run.ctls = new Set([ctl]); run.whole = 1;
  assert.equal(run.abortAll("steered by the user"), true);
  assert.equal(ctl.signal.aborted, false);
  assert.equal(run.abortAll("stopped by the user"), true);
  assert.equal(ctl.signal.aborted, true);
});
