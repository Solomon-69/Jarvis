import { rulesOf, withRules } from "../src/rules/index.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readLine, slimRows, slimText, slimChange, findRows } from "../src/fast/slim.js";
import { findNamed, namedTargets } from "../src/fast/targets.js";
import { fastStep, keyRun, menuPath } from "../src/fast/steps.js";
import { segments, fastAct, appFor } from "../src/fast/plan.js";
import { fastTools, ownHelp } from "../src/fast/tools.js";
import { deletesByPlaceTwice } from "../src/fast/one-delete.js";
import { Stages } from "../src/agent/stages.js";
import { View } from "../src/fast/view.js";
import { Engine } from "../src/engine.js";
import { claudeName, claudeModelId, DEFAULT_CLAUDE_EFFORT } from "../src/agent/reasoning.js";

const TREE = `Window: "Untitled", App: TextEdit.
0 standard window Untitled, ID: _NS:34, Secondary Actions: Raise
\t1 split group
\t\t2 outline ID: list
\t\t\t3 outline row (selected)
\t\t\t\t4 cell
\t\t\t\t\t5 text Value: Trips
\t\t\t\t\t6 text Value: 3 notes
\t\t\t7 outline row
\t\t\t\t8 cell
\t\t\t\t\t9 text Value: Recipes
\t10 button (disabled) Share, Help: Share it
\t11 text entry area ID: First Text View, Value: hello
\t12 check box Description: Wrap, Value: 1
\t13 scroll bar
\t14 text Value: Ready
\t15 button Description: close, ID: _XCUI:CloseWindow
16 menu bar
\t17 TextEdit
\t18 File`;

test("a line of the tree is read into its parts", () => {
  assert.deepEqual(readLine("\t10 button (disabled) Share, Help: Share it"), { n: 10, depth: 1, role: "button", states: ["disabled"], name: "Share", help: "Share it", value: "", id: "" });
  const pop = readLine("3 pop up button Description: Font, Value: Helvetica, Neue, ID: f1");
  assert.deepEqual([pop.role, pop.name, pop.value, pop.id], ["pop up button", "Font", "Helvetica, Neue", "f1"]);
});

test("the short screen keeps what can be used and drops the boxes", () => {
  const t = slimText(slimRows(TREE));
  assert.match(t, /3 row \(selected\) "Trips · 3 notes"/);
  assert.match(t, /7 row "Recipes"/);
  assert.match(t, /10 button "Share" \(off\)/);
  assert.match(t, /11 text area "First Text View" = "hello"/);
  assert.match(t, /12 check box "Wrap" \(ticked\)/);
  assert.match(t, /menus: TextEdit, File/);
  assert.ok(!/scroll bar|split group|_NS:34/.test(t));
  assert.ok(t.length < TREE.length / 2);
  assert.match(findRows(slimRows(TREE), "recipes|zebra"), /7 row "Recipes"/);
  assert.match(findRows(slimRows(TREE), "zebra"), /nothing on the screen says zebra/);
});

test("after an action only what changed is said", () => {
  const a = slimRows(TREE), b = slimRows(TREE.replace("Value: hello", "Value: hello world").replace("\t10 button (disabled) Share, Help: Share it\n", ""));
  const r = slimChange(a, b);
  assert.equal(r.whole, false);
  assert.match(r.text, /11 text area .*hello world/);
  assert.match(r.text, /gone: 10 button/);
  assert.ok(!/Recipes/.test(r.text));
  assert.equal(slimChange(a, slimRows(TREE)).same, true);
  assert.equal(slimChange(a, slimRows(TREE.replace('"Untitled"', '"Letter"'))).whole, true);
});

const SHEET = `Window: "Doc", App: Pages.
0 standard window Doc
\t1 button Delete
\t2 link Read more
\t\t3 text Value: Read more
\t4 button Read more about cookies
\t5 sheet
\t\t6 text Value: Delete it?
\t\t7 button Delete
\t\t8 button Cancel
\t9 text field Description: Search
\t10 button Page 1
\t11 button Page 2`;

test("a name finds the one thing that fits, and the open sheet comes first", () => {
  assert.equal(findNamed(SHEET, "Delete").n, 7);
  assert.equal(findNamed(SHEET, "read more").n, 2);
  assert.equal(findNamed(SHEET, "Search", { field: true }).n, 9);
  assert.equal(findNamed(SHEET, "button Page 2").n, 11);
  assert.equal(findNamed(SHEET, "Page").many.length, 2);
  assert.ok(findNamed(SHEET, "Export").none);
});

test("a name that is not there yet is waited for; one that never comes names what is there", async () => {
  let reads = 0, t = 0;
  const x = { ax: async () => (++reads < 3 ? SHEET : SHEET.replace("Cancel", "Continue")) };
  const opts = { now: () => t, sleep: async (ms) => { t += ms; } };
  assert.equal(await namedTargets(x, "Pages", opts)("Continue"), 8);
  await assert.rejects(namedTargets(x, "Pages", opts)("Export"), /nothing called "Export" came up.*There is: /s);
  assert.equal(await namedTargets(x, "Pages", opts)(12), 12);
});

test("steps are put together by app; a link goes to a browser, a file to its app", () => {
  assert.deepEqual(menuPath("File > Export To > PDF…"), ["File", "Export To", "PDF…"]);
  const s = segments("Notes", [{ press: "New" }, { type: "x" }, { open: "https://example.org/a" }, { press: 3 }, { app: "Finder", key: "cmd+n" }, { open: "~/a/b.pdf" }]);
  assert.deepEqual(s.list, [{ app: "Notes", steps: [{ click: "New" }, { type: "x" }] }, { open: { app: "Safari", url: "https://example.org/a" } }, { app: "Safari", steps: [{ click: 3 }] },
    { app: "Finder", steps: [{ key: "cmd+n" }] }, { open: { app: "Preview", file: "~/a/b.pdf" } }]);
  assert.equal(appFor("x.csv"), "Numbers");
});

// A run that records what it is asked, over a pretend app whose text field takes what is typed.
function pretend({ stuck = false } = {}) {
  const sent = [];
  let value = "hello";
  const x = { ax: async () => TREE.replace("Value: hello", `Value: ${value}`), settled: async () => TREE.replace("Value: hello", `Value: ${value}`),
    click: async (_a, n) => { sent.push(["click", n]); return "ok"; }, key: async (_a, k) => { sent.push(["key", k]); }, type: async (_a, s) => { sent.push(["type", s]); if (!stuck) value += s; },
    menu: async (_a, p) => { sent.push(["menu", p.join(">")]); return { chose: p.join(" > ") }; } };
  const engine = new Engine(x, null);
  const run = { inbox: [], shown: null, execute: async (name, args) => { const r = await engine.plan(args); return { content: [{ type: "text", text: JSON.stringify(r) }], isError: !r.ok }; },
    reply: (t) => { run.shown = t; return { content: [{ type: "text", text: "Shown to the user." }] }; } };
  return { run, sent, view: new View() };
}

test("one act does the job and says the words by itself", async () => {
  const { run, sent, view } = pretend();
  const r = await fastAct(run, { app: "TextEdit", steps: [{ menu: "File > New" }, { type: " there", into: "First Text View" }], say: "Written." }, view);
  assert.equal(run.shown, "Written.");
  assert.equal(r.said, true);
  assert.deepEqual(sent, [["menu", "File>New"], ["click", 11], ["type", " there"]]);
});

test("keys that changed nothing on the screen are not called done, though a wait before them held", async () => {
  for (const [moves, words] of [[false, null], [true, "Pressed."]]) {
    const { run, view } = pretend();
    let n = 0;
    run.execute = async (name) => ({ isError: false, content: [{ type: "text", text: name === "observe" ? 'Window: "keys 0", App: Safari.' : JSON.stringify({ ok: true, effect: "confirmed", failed: null, state: `Window: "keys ${moves ? ++n : 0}", App: Safari.`, events: [{ i: 0, effect: "confirmed" }, { i: 1, effect: "unverifiable" }] }) }] });
    await fastAct(run, { app: "Safari", steps: [{ wait: { ax_contains: "2048" } }, { key: "up" }], say: "Pressed." }, view);
    assert.equal(run.shown, words);
  }
});

test("a step that fails stops the rest, and the words are kept back", async () => {
  const { run, sent, view } = pretend();
  view.look("TextEdit", TREE);
  const r = await fastAct(run, { app: "TextEdit", steps: [{ key: "cmd+n" }, { press: "Share" , option: 5 }, { type: "never" }], say: "Done." }, view);
  assert.equal(run.shown, null);
  assert.ok(r.isError);
  assert.match(r.content[0].text, /step 2 .* failed: .*The 1 step\(s\) after it did not run/s);
  assert.ok(!sent.some(([k]) => k === "type"));
});

test("when nothing on the screen changed it says that it is not certain", async () => {
  const { run, view } = pretend({ stuck: true });
  view.look("TextEdit", TREE);
  const r = await fastAct(run, { app: "TextEdit", steps: [{ type: "x" }], say: "Done." }, view);
  assert.equal(run.shown, null);
  assert.match(r.content[0].text, /not certain/);
});

test("what sends or deletes is not pressed twice in one task", async () => {
  const { run, sent, view } = pretend();
  await fastAct(run, { app: "TextEdit", steps: [{ menu: "Message > Send" }] }, view);
  const r = await fastAct(run, { app: "TextEdit", steps: [{ menu: "Message > Send" }] }, view);
  assert.match(r.content[0].text, /already pressed/);
  assert.equal(sent.length, 1);
});

test("the short tools are short, and the rare ones explain themselves", () => {
  assert.ok(JSON.stringify(fastTools()).length < 25020); // deleting notes and reminders by title is 200 of it; the part of a page to scroll to is 100 of it, a reminder changed and the weather are 100 of it, the thought behind a guess, for the one who talks, is 104 of it, keys held down are 219 of it, sentences corrected beside a table are 102 of it, plans by rules are 100 of it, words in a colour are 45 of it, Word files and web pages are 24 of it, a PDF written and one letter for each line of a list are 343 of it, a list summed up by group and month is 33 of it, archives unpacked are 100 of it, words changed in a text file are 240 of it, in many files at once 90, a new text file is 38 of it, doubles and folders compared are 26 of it, an Excel file made by rules is 160 of it, one changed 55 and several lists made one 50 (28 Dec 2026), many pages at once, a page written as HTML and what becomes of the pages read are 640 of it (28 Dec 2026), the same facts for several names is 230 of it (27 Dec 2026), a game that plays itself until its goal is 220 of it (27 Dec 2026), close_opened is 360 of it, sound_rule is 900 of it, making one PDF out of others is 330 of it, the name of the table that is meant is 120 of it, run_command is 780 of it, the steps that answer what they see without asking 520, a row of steps under a name 360, login 700 (26 Dec 2026)
  assert.match(ownHelp("options"), /args: \{/);
  assert.match(ownHelp("x"), /no topic/);
});

test("Claude is Sonnet 5.6 on medium unless something else was picked, and is called that", () => {
  assert.equal(claudeModelId(""), "claude-sonnet-5-6");
  assert.equal(claudeModelId("opus"), "opus");
  assert.equal(DEFAULT_CLAUDE_EFFORT, "medium");
  assert.equal(claudeName("claude-sonnet-5-6"), "Claude Sonnet 5.6");
  assert.equal(claudeName("claude-haiku-5-5-20261001"), "Claude Haiku 5.5");
  assert.equal(claudeName("opus"), "Claude Opus");
});

test("the save routine checks the folder and never saves over a file", async () => {
  const { run, view } = pretend(), dir = mkdtempSync(join(tmpdir(), "fast-"));
  writeFileSync(join(dir, "a.txt"), "x");
  const at = (save) => fastAct(run, { app: "TextEdit", steps: [{ save }] }, view).then((r) => r.content[0].text);
  assert.match(await at({ name: "a.txt", folder: dir }), /already in .* nothing was saved over it/);
  assert.doesNotMatch(String(await withRules(rulesOf(["save it as a.txt and replace the old one"]), () => at({ name: "a.txt", folder: dir }))), /already in/);
  assert.match(await at({ name: "a.txt", folder: join(dir, "none") }), /there is no folder/);
});

test("two calls of one step each in a row are told to go together, once", async () => {
  const { run, view } = pretend();
  const one = async (t) => (await fastAct(run, { app: "TextEdit", steps: [{ type: t }] }, view)).content[0].text;
  assert.doesNotMatch(await one("a"), /in one act/);
  assert.match(await one("b"), /in one act/);
  assert.doesNotMatch(await one("c"), /in one act/);
});

test("the stages of a spoken request start at its last word", () => {
  const s = new Stages();
  assert.equal("heard_ms" in s.summary(), false);
  s.heard = 480;
  assert.equal(s.summary().heard_ms, 480);
});

test("a row of keys goes so many times over", () => {
  const r = segments("Safari", [{ keys: ["up", "left"], repeat: 3 }, { key: "return" }]);
  assert.deepEqual(r.list[0].steps.map((k) => k.key), ["up", "left", "up", "left", "up", "left", "return"]);
  assert.match(segments("Safari", [{ keys: ["a", "b", "c", "d", "e", "f"], repeat: 60 }]).error, /300/);
});

test("a pop-up menu is found by the word before it, not the word itself", () => {
  const tree = "0 standard window Export\n\t1 text Format:\n\t2 pop up button PNG\n\t3 button Save";
  assert.equal(findNamed(tree, "Format", { popup: true }).n, 2);
});

test("an address of one of the Mac's own apps opens in that app", () => {
  assert.deepEqual(segments("", [{ open: "https://maps.apple.com/?q=Louvre" }, { open: "https://example.org" }]).list.map((l) => l.open.app), ["Maps", "Safari"]);
});

test("choose is done at once when the app opened the file by itself", async () => {
  const dir = mkdtempSync(join(tmpdir(), "osd-choose-")), file = join(dir, "crews.csv");
  writeFileSync(file, "a");
  for (const name of ["crews", "crews.csv"]) {
    const x = { ax: async () => `0 standard window ${name}, ID: main, Secondary Actions: Raise\n\t1 button Bold` };
    assert.equal(await fastStep({ x }, "Numbers", { choose: file }, {}), "crews.csv is open already");
  }
});

test("a run of keys: pad types a time on the number pad, and each key goes through the same guarded press", async () => {
  assert.deepEqual(keyRun(" shift+2 pad:405  i "), ["shift+2", "kp_4", "kp_0", "kp_5", "kp_enter", "i"]);
  const pressed = [], x = { key: async (app, k) => { pressed.push(k); } };
  assert.equal(await fastStep({ x }, "A", { keys: "cmd+k d" }, { on: async () => {} }), "pressed 2 keys");
  assert.deepEqual(pressed, ["cmd+k", "d"]);
  await assert.rejects(fastStep({ x }, "A", { keys: "" }, { on: async () => {} }), /1 to 60/);
});

test("a menu command that is off for a moment is tried again", async () => {
  let n = 0; const x = { menu: async () => { if (++n < 3) throw new Error("the menu command A is switched off now"); return { chose: "A" }; } };
  assert.equal(await fastStep({ x }, "A", { menu: "A" }, { on: async () => {} }), "chose A");
});

test("a run of keys goes out in rows, and one that presses what has the focus starts a row of its own", async () => {
  const rows = [], x = { keys: async (app, l) => { rows.push(l); }, key: async (app, k) => { rows.push([k]); } };
  await fastStep({ x }, "A", { keys: "cmd+shift+a pad:60 d Return" }, { on: async () => {} });
  assert.deepEqual(rows, [["cmd+shift+a", "kp_6", "kp_0"], ["kp_enter"], ["d"], ["Return"]]);
});

test("one act never deletes a second row by a number read before the first delete", async () => {
  const del = { menu: "Edit > Delete Note" };
  assert.equal(deletesByPlaceTwice([{ click: 120 }, del, { click: 152 }, del]), true);
  assert.equal(deletesByPlaceTwice([{ click: [10, 20] }, { key: "cmd+delete" }, { click: [10, 40] }, { key: "cmd+delete" }]), true);
  assert.equal(deletesByPlaceTwice([{ click: 120 }, del, { click: "Delete" }]), false, "the question after it");
  assert.equal(deletesByPlaceTwice([{ click: 120 }, { type: "ab" }, { key: "delete" }, { click: 7 }, { key: "delete" }]), false, "letters");
  const calls = [], run = { execute: async (n) => { calls.push(n); return { content: [{ type: "text", text: "{}" }] }; } };
  const r = await fastAct(run, { app: "Notes", steps: [{ press: 120 }, del, { press: 152 }, del] }, {});
  assert.equal(r.isError, true); assert.deepEqual(calls, []);
});

test("a right click reaches the app as one, and no other button does", async () => {
  const got = [], engine = Object.create(Engine.prototype);
  engine.x = { name: "x", click: async (...a) => { got.push(a); return "ok"; } };
  await engine.act("Notes", { click: 4, button: "right" }, null, { target: async () => 4 });
  assert.deepEqual(got, [["Notes", 4, { button: "right" }]]);
  await assert.rejects(engine.act("Notes", { click: 4, button: "middle" }, null, { target: async () => 4 }), /left or right/);
});

test("an app named by its id is opened as an app, an address as a page", () => {
  assert.deepEqual(segments(null, [{ open: "com.apple.VoiceMemos" }]).list, [{ open: { app: "com.apple.VoiceMemos" } }]);
  assert.equal(segments(null, [{ open: "apple.com" }]).list[0].open.url, "apple.com");
});

test("read: the rows with the words, as soon as they are there", async () => {
  let looks = 0;
  const x = { ax: async () => (++looks < 3 ? "0 standard window Denali\n" : "0 standard window Denali\n\t1 text Value: Elevation\n\t2 link Description: 6,190 m\n\t3 button Weather\n") };
  const note = await fastStep({ x }, "Safari", { read: "elevation|first ascent" }, { target: async () => 1, on: async () => {} });
  assert.match(note, /^read: /); assert.match(note, /6,190 m/); assert.ok(!/Weather/.test(note)); assert.equal(looks, 3);
  await assert.rejects(() => fastStep({ x }, "Safari", { read: " " }, { on: async () => {} }), /needs words/);
});

test("follow: the same thing pressed wherever it is next, until it is gone or was pressed often enough", async () => {
  const way = [[10, 10], [50, 60], [90, 20]], did = []; let i = 0;
  const x = { like: async () => {}, click: async (_a, p) => did.push(p), likeNext: async () => ({ at: way[++i] ?? null }) };
  const opts = { target: async (t) => t, on: async () => {} };
  assert.match(await fastStep({ x }, "Safari", { follow: [10, 10], times: 30 }, opts), /pressed it 3 times, then nothing/);
  assert.deepEqual(did, way);
  i = 0; did.length = 0;
  assert.equal(await fastStep({ x }, "Safari", { follow: [10, 10], times: 2 }, opts), "pressed it 2 times"); assert.equal(did.length, 2);
  await assert.rejects(() => fastStep({ x }, "Safari", { follow: "Target" }, { ...opts, target: async () => 7 }), /needs a point/);
});

test("a command whose counterpart is in the menu was carried out before: no failure, and nothing to put back", async () => {
  const x = { menu: async () => { throw new Error('native menu: not-found: no single menu item "Show Path Bar" in View; it holds: as Icons | Clean Up | Hide Path Bar | Show Status Bar'); } }, opts = { target: async (t) => t, on: async () => {} };
  assert.match(await fastStep({ x }, "Finder", { menu: "View > Show Path Bar" }, opts), /^nothing to do: the menu offers "Hide Path Bar".*leave it as it is/);
  await assert.rejects(() => fastStep({ x }, "Finder", { menu: "View > Show Tab Bar" }, opts), /no single menu item/);
});
