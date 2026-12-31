// Round r12, 27 Dec 2026: a table in TextEdit was changed by clicks at guessed places and came out wrong; a button to be pressed six times was refused twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTextEdit } from "../src/agent/native-tools/iwork.js";
import { segments } from "../src/fast/plan.js";
import { rulesOf, withRules } from "../src/rules/index.js";

const rows = [["Name", "Plot"], ["Oliver", "12"]];
const deps = (page, over = {}) => { const seen = []; return { seen, run: async (bin, a) => { seen.push([bin, ...a].join(" ")); return page ? JSON.stringify(page) : ""; }, rt: { executor: { op: async (op, a) => { seen.push({ op, ...a }); return { rows: a.rows ?? [["Name", "Plot"], ["Yusuf", "12"]], tables: 1, ...over }; } } } }; };

test("a table is made on a new page or saved as a rich text file", async (t) => {
  const d = deps();
  assert.match((await runTextEdit({ action: "create_table", rows, title: "Plots" }, d)).text, /^ok: .*not saved yet.*\n1\tName\tPlot\n2\tOliver\t12$/s);
  assert.deepEqual(d.seen.find((s) => s.op), { op: "texttable", do: "add", rows, title: "Plots", blank: true, app: "com.apple.TextEdit" });
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "jarvis-table-"))); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const f = deps(); f.home = dir; await runTextEdit({ action: "create_table", rows, save_path: "~/Plots" }, f);
  assert.equal(f.seen[0].path, join(dir, "Plots.rtf")); assert.equal(existsSync(join(dir, "Plots.rtf")), false);
});

test("a change goes to the page's own table, and a saved page is saved again", async () => {
  const d = deps({ name: "Plots.rtf", path: "/Users/x/Plots.rtf" });
  const r = await runTextEdit({ action: "edit_table", document: "Plots", cells: { A2: "Yusuf" }, add_rows: [["Dylan", 9]], remove_rows: [3], sort_by: "Name" }, d);
  assert.match(r.text, /“Plots\.rtf” is now, saved:\n1\tName\tPlot\n2\tYusuf\t12/);
  assert.deepEqual(d.seen.find((s) => s.op), { op: "texttable", do: "change", cells: { A2: "Yusuf" }, add: [["Dylan", "9"]], remove: ["3"], sort_by: "Name", descending: false, app: "com.apple.TextEdit" });
  assert.ok(d.seen.some((s) => /save document/.test(s)));
  assert.match((await runTextEdit({ action: "edit_table" }, d)).text, /^error: edit_table needs/);
});

test("a page that is just opening is waited for, another name is not", async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "jarvis-table-"))); t.after(() => rmSync(dir, { recursive: true, force: true }));
  let looks = 0; const d = deps({ name: "York.rtf", path: join(dir, "York.rtf") }), run = d.run; d.home = dir;
  d.run = async (bin, a) => { if (/no open page is called that/.test(a.join(" ")) && ++looks < 3) throw new Error("no open page is called that: Untitled 11"); return run(bin, a); };
  await runTextEdit({ action: "create_table", rows, save_path: "~/York" }, d);
  assert.match((await runTextEdit({ action: "edit_table", document: "York", cells: { A2: "Yusuf" } }, d)).text, /“York\.rtf” is now/);
  assert.equal(looks, 3);
  looks = -9; const other = await runTextEdit({ action: "edit_table", document: "Leeds", cells: { A2: "Yusuf" } }, d).catch((e) => ({ text: e.message }));
  assert.match(other.text, /no open page is called that/); assert.equal(looks, -8);
});

test("a row is made bold and coloured by the tool, not by dragging over it", async () => {
  const d = deps({ name: "Plots.rtf", path: "/Users/x/Plots.rtf" });
  const r = await runTextEdit({ action: "edit_table", style: { 2: { bold: true, colour: "red", size: 40 } } }, d);
  assert.deepEqual(d.seen.find((s) => s.op).style, { 2: { bold: true, color: "red" } });
  assert.match(r.text, /look changed: row 2 bold and red$/);
  assert.match((await runTextEdit({ action: "edit_table", style: ["red"] }, d)).text, /^error: style names rows/);
});

test("one press as many", () => {
  const clicks = (s) => segments("Safari", [s]).list[0].steps.map((x) => x.click);
  assert.deepEqual(clicks({ press: 14, times: 3 }), [14, 14, 14]);
  assert.deepEqual(clicks({ press: 14, count: 4 }), [14, 14, 14, 14]);
  assert.deepEqual(clicks({ press: [[14], [14], [19]] }), [14, 14, 19]);
  assert.deepEqual(clicks({ press: [14, 14, 19] }), [14, 14, 19]);
  assert.deepEqual(clicks({ press: [120, 300] }), [[120, 300]]);
  assert.deepEqual(clicks({ press: [[120, 300], [140, 300]] }), [[120, 300], [140, 300]]);
  assert.deepEqual(segments("Safari", [{ press: 14, count: 2 }]).list[0].steps, [{ click: 14, count: 2 }]);
  assert.match(segments("Safari", [{ press: 14, times: 900 }]).error, /more than 300/);
});

test("a new table never lands on another page: the new page is found by its name, unsaved and empty, and brought to the front", async () => {
  const d = deps(); await runTextEdit({ action: "create_table", rows, title: "Lakes" }, d);
  const made = d.seen.findIndex((s) => /make new document/.test(s)), front = d.seen.findIndex((s) => /!d\.path\(\) && d\.text\(\) === ""/.test(s)), put = d.seen.findIndex((s) => s.op);
  assert.ok(made >= 0 && front > made && put > front); assert.equal(d.seen[put].blank, true);
  const named = deps({ name: "Plots", path: null }); await runTextEdit({ action: "create_table", rows, document: "Plots" }, named);
  assert.equal(named.seen.find((s) => s.op).blank, undefined); // a page that was named may have words
});

test("sentences beside the table are changed in the same step, after the cells; what is not on the page is said", async () => {
  const d = deps({ name: "Budapest.rtf", path: "/Users/x/Budapest.rtf" }), run = d.run; let script = "";
  d.run = async (bin, a) => { if (/paragraphs/.test(a.join(" "))) { script = a.at(-1); d.seen.push("sentences"); return JSON.stringify(["Nobody wrote this."]); } return run(bin, a); };
  const r = await runTextEdit({ action: "edit_table", document: "Budapest", cells: { A2: "Yusuf" }, sentences: { "Prices “unknown”.": "For citizens.", "Nobody wrote this.": "x" } }, d);
  assert.match(r.text, /is now, saved:[^]*\nsentences changed: 1\nnot on the page in these words, so not changed: “Nobody wrote this\.”$/);
  assert.doesNotThrow(() => new Function("Application", script), "the script for TextEdit can be read"); assert.match(script, /\["Prices “unknown”\.","For citizens\."\]/);
  assert.ok(d.seen.findIndex((s) => s.do === "change") < d.seen.indexOf("sentences")); assert.ok(d.seen.indexOf("sentences") < d.seen.findIndex((s) => /save document/.test(s)));
});
test("sentences alone leave the cells as they are; a page that does not answer keeps its cells", async () => {
  const d = deps({ name: "Budapest.rtf", path: "/Users/x/Budapest.rtf" }), run = d.run;
  d.run = async (bin, a) => { if (/paragraphs/.test(a.join(" "))) throw new Error("no answer"); return run(bin, a); };
  assert.match((await runTextEdit({ action: "edit_table", sentences: { "Old.": "" } }, d)).text, /^ok: [^]*so not changed: “Old\.”$/);
  assert.equal(d.seen.find((s) => s.op).do, "read"); assert.match((await runTextEdit({ action: "edit_table", sentences: {} }, d)).text, /^error: edit_table needs/);
});

test("where no script may talk to TextEdit, a new page is made as a file instead of by hand", async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "jarvis-table-"))); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const d = deps(), run = d.run; d.home = dir;
  d.run = async (bin, a) => { if (/osascript/.test(bin)) throw Object.assign(new Error("Jarvis may not control TextEdit by script yet."), { code: "NO_SCRIPT" }); return run(bin, a); };
  const table = await runTextEdit({ action: "create_table", rows, title: "Plots / 2026" }, d);
  assert.match(table.text, /^ok: saved .*Documents\/Plots 2026\.rtf[\s\S]*say where/);
  assert.equal(d.seen.find((s) => s.op).path, join(dir, "Documents", "Plots 2026.rtf"));
  const words = await runTextEdit({ action: "write_document", text: "# Pack\nboots" }, d);
  assert.match(words.text, /^ok: saved .*Documents\/Pack\.txt[\s\S]*say where/);
  assert.match((await runTextEdit({ action: "write_document", text: "Pack\nsocks" }, d)).text, /Documents\/Pack 2\.txt/); // never over another one
  const named = await runTextEdit({ action: "create_table", rows, document: "Plots" }, d).catch((e) => ({ text: `error: ${e.message}` })); // a page that is open stays the one that is meant
  assert.match(named.text, /may not control/);
});

test("a sentence of the page that was just written is changed in the file where no script may talk to TextEdit", async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "jarvis-page-"))); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const d = deps(), run = d.run, file = join(dir, "Ghent.txt"); d.home = dir;
  d.run = async (bin, a) => { if (/osascript/.test(bin)) throw Object.assign(new Error("Jarvis may not control TextEdit by script yet."), { code: "NO_SCRIPT" }); return run(bin, a); };
  const grown = []; d.rt.executor.op = async (op, args) => { grown.push(op); copyFileSync(args.parts.at(-1), args.path); return {}; };
  await runTextEdit({ action: "write_document", text: "Ghent\nThe castle is closed.\nBring a coat.", save_path: file }, d);
  const r = await runTextEdit({ action: "edit_table", document: "Ghent.txt", sentences: { "The castle is closed.": "The castle is open.", "No such words.": "x" } }, d);
  assert.match(r.text, /^ok: “Ghent\.txt” is corrected[\s\S]*“No such words\.”/);
  assert.equal(readFileSync(file, "utf8").trim(), "Ghent\nThe castle is open.\nBring a coat.");
  const again = (document) => runTextEdit({ action: "edit_table", document, sentences: { "Bring a coat.": "" } }, d).then((x) => x.text, (e) => e.message);
  assert.match(await again("Antwerp"), /may not control/);
  writeFileSync(file, "somebody else's words"); utimesSync(file, 1, 1);
  assert.match(await again("Ghent"), /may not control/); assert.equal(readFileSync(file, "utf8"), "somebody else's words");
});

test("a new page whose name is taken gets a free one; the one that is there stays", async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "jarvis-page-"))); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const d = deps(), file = join(dir, "Ghent.txt"); d.home = dir; writeFileSync(file, "mine");
  const write = (said) => withRules(rulesOf([said]), () => runTextEdit({ action: "write_document", text: "Ghent\nThe castle.", save_path: file }, d));
  const r = await write("Write a plan for one day in Ghent in a new TextEdit document");
  assert.match(r.text, /Ghent 2\.txt \(“Ghent\.txt” was there already and stays as it is\)/); assert.equal(readFileSync(file, "utf8"), "mine");
  await assert.rejects(write("Add the castle to my Ghent list"), /writing over/); assert.equal(readFileSync(file, "utf8"), "mine"); assert.equal(existsSync(join(dir, "Ghent 3.txt")), false);
});
