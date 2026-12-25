import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseList, parseRecipes, readRecipe, suiteAsked } from "../src/suite/list.js";
import { Results, median, summary } from "../src/suite/report.js";
import { SuiteRun } from "../src/suite/runner.js";
import { putBackLater, putInPlace, sceneOf } from "../src/suite/stage.js";

const LIST = `# List\n\n## 4. Menu bar\n\n| ID | Test | Say this | Passes when | Lane |\n| --- | --- | --- | --- | --- |\n| 4.1 | Volume | Set volume to 30% | Volume reads 30 | Direct |\n| 4.2 | Dark | Switch to dark | It is dark | Direct |\n
## 10. Calendar\n\n| ID | Test | Say this | Passes when | Lane |\n| --- | --- | --- | --- | --- |\n| 10.1 | New event | Add Test tomorrow at 3 | Event on right day | Direct |\n
## 17. Power\n\n| 17.4 | Sleep (run last) | Sleep my Mac | Mac sleeps | Direct |\n`;

test("a list is read with its categories, what runs last, and test names of our own", () => {
  const l = parseList(LIST);
  assert.deepEqual(l.map((t) => [t.id, t.cat, t.last]), [["4.1", "4. Menu bar", false], ["4.2", "4. Menu bar", false], ["10.1", "10. Calendar", false], ["17.4", "17. Power", true]]);
  assert.equal(l[2].say, "Add Jarvis Test tomorrow at 3");
  assert.equal(l[3].test, "Sleep");
});

test("only words that ask for a test list start one", () => {
  const home = mkdtempSync(join(tmpdir(), "suite-")), dir = join(home, "Documents", "Jarvis Test");
  mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "Mac test list.md"), LIST);
  const ask = suiteAsked('Jarvis, test everything in "Mac test list.md" in Documents/Jarvis Test.\n\nRules\n- Only to me.', home);
  assert.equal(ask.dir, dir); assert.match(ask.rules, /Only to me/); assert.equal(ask.goOn, false);
  const flat = suiteAsked('Jarvis, test everything in "Mac test list.md" in Documents/Jarvis Test. How to do the tests - Only to me. Paint - Follow every recipe in "Jarvis painting recipes.md".', home); // a box of one line loses the line ends
  assert.equal(flat.dir, dir); assert.match(flat.rules, /^How to do the tests - Only to me.*painting recipes/);
  assert.deepEqual(suiteAsked('test categories 4 to 6 and 9 in "Mac test list.md"', home).cats, [4, 5, 6, 9]);
  assert.deepEqual(suiteAsked('run tests 4.1, 4.2 in "Mac test list.md"', home).ids, ["4.1", "4.2"]);
  assert.equal(suiteAsked('continue the tests in "Mac test list.md"', home).goOn, true);
  for (const t of ["test my microphone", "open \"Mac test list.md\"", "run the shortcut called \"Test\""]) assert.equal(suiteAsked(t, home), null, t);
});

test("recipes are the headings with a number", () => {
  assert.deepEqual(parseRecipes("# R\n\n## How to\nx\n\n## 1. Sunset\ncode\n\n## 2. Lights\nmore\n\n## Ideas\ny").map((r) => [r.n, r.title]), [[1, "Sunset"], [2, "Lights"]]);
});

test("the middle time, and the summary of a run", () => {
  assert.equal(median([3, 1, 2]), 2); assert.equal(median([4, 1, 2, 3]), 2.5); assert.equal(median([]), null);
  const row = (id, pass, ms, more = {}) => ({ id, cat: "4. Menu bar", test: `T${id}`, pass, ms, method: "direct", note: "why", round: 0, ...more });
  const s = summary({ rows: [row("4.1", true, 4000), row("4.2", false, 9000), row("4.1", true, 1000, { round: 1 })], rounds: [{ n: 1, before: 4000, after: 1000 }], needs: ["9.7 needs Messages"], started: Date.now() });
  assert.match(s, /1 passed, 1 failed/); assert.match(s, /\| 4\. Menu bar \| 1 \| 1 \| 4\.00 s \| 1\.00 s \|/); assert.match(s, /4\.2 T4\.2: why/); assert.match(s, /Needs you\n- 9\.7/);
});

function fakeRuns(answers) {
  const subs = new Set(), said = [], runs = { runs: new Map(), seq: 0, rt: {}, said_: said, subscribe: (f) => { subs.add(f); return () => subs.delete(f); }, publish: (e) => subs.forEach((f) => f(e)) };
  const begin = (words, kind) => {
    const run = { id: `r${said.length}`, instant: kind === "start", stats: kind === "start" ? null : { tool_calls: 2 }, stop() {} }, a = answers(words, kind, said.length);
    said.push([kind, words]); runs.runs.set(run.id, run);
    if (a) setImmediate(() => runs.publish({ type: "final", run_id: run.id, ok: a[0], text: a[1] }));
    return run;
  };
  return Object.assign(runs, { start: (w) => begin(w, "start"), delegate: (w) => begin(w, "delegate") });
}
const T = { id: "4.1", cat: "4. Menu bar", test: "Volume", say: "Set volume to 30%", passes: "Volume reads 30" };

test("a pass is what the second look says, not what the work says", async () => {
  let looks = 0;
  const runs = fakeRuns((w) => (/^Check only/.test(w) ? [true, ++looks === 1 ? "FAIL volume reads 40" : "PASS volume reads 30"] : [true, "Volume is 30."]));
  const r = await new SuiteRun(runs, { dir: tmpdir(), rules: "" }, "x").one(T);
  assert.equal(r.pass, true);
  assert.deepEqual(runs.said_.map(([k]) => k), ["start", "delegate", "delegate", "delegate"], "the second try goes past the direct command");
});

test("three tries at most, and what only the person can give is written down at once", async () => {
  const never = new SuiteRun(fakeRuns((w) => (/^Check only/.test(w) ? [true, "FAIL no"] : [true, "Done."])), { dir: tmpdir(), rules: "" }, "x");
  assert.equal((await never.one(T)).pass, false);
  assert.equal(never.runs.said_.length, 6);
  const locked = new SuiteRun(fakeRuns((w) => (/^Check only/.test(w) ? [true, "FAIL it asks for a password"] : [false, "macOS asks for your password."])), { dir: tmpdir(), rules: "" }, "x");
  assert.equal((await locked.one(T)).pass, false);
  assert.equal(locked.needs.length, 1);
  assert.equal(locked.runs.said_.length, 2);
});

test("results go to disk test by test, and a run goes on where it was", () => {
  const dir = mkdtempSync(join(tmpdir(), "suite-")), r = new Results(dir);
  r.add({ ...T, pass: true, ms: 420, method: "direct", note: "reads 30, as asked" });
  assert.equal(readFileSync(join(dir, "results.csv"), "utf8"), 'id,test,pass or fail,seconds,method,note\n4.1,Volume,pass,0.42,direct,"reads 30, as asked"\n');
  assert.deepEqual([...new Results(dir, { goOn: true }).done], ["4.1"]);
});

test("what cannot be seen is no pass", async () => {
  const runs = fakeRuns((w) => (/^Check only/.test(w) ? [true, "UNSURE the camera cannot be seen"] : [true, "Done."]));
  const r = await new SuiteRun(runs, { dir: tmpdir(), rules: "" }, "x").one(T);
  assert.equal(r.pass, false); assert.match(r.note, /^not proven: the camera/); assert.equal(runs.said_.length, 2);
});

test("a phrase about what is in front gets a file of the test run in front of it", async () => {
  const typing = "7. Typing and clipboard", scene = (cat, say) => sceneOf({ cat, say });
  for (const say of ["Undo that", "Fix the spelling in this note", "Type: hello", "Replace test with check"]) assert.ok(scene(typing, say), say);
  assert.equal(scene(typing, "What's on my clipboard?"), null);
  assert.ok(scene("12. Preview and PDFs", "Rotate this page")); assert.equal(scene("4. Menu bar", "Set volume to 30%"), null);
  const runs = fakeRuns(() => [true, "Done."]), r = await new SuiteRun(runs, { dir: join(tmpdir(), "no-such-folder"), rules: "" }, "x").one({ ...T, cat: typing, say: "Undo that" });
  assert.equal(r.pass, null); assert.equal(runs.said_.length, 0, "without its file the test is not run on something else");
});

test("files a test sorted away come back", () => {
  const dir = mkdtempSync(join(tmpdir(), "suite-"));
  mkdirSync(join(dir, "Documents")); writeFileSync(join(dir, "Documents", "list.md"), "x");
  putInPlace(dir, ["list.md"]);
  assert.equal(readFileSync(join(dir, "list.md"), "utf8"), "x");
});

test("the volume and a full screen are put back after their test", async () => {
  const ran = [], said = [], script = async (s) => { ran.push(s); return "16|false"; }, say = async (w) => said.push(w);
  await (await putBackLater({ say: "Set volume to 30%" }, say, { script }))();
  assert.equal(ran.at(-1), "set volume output volume 16 output muted false");
  await (await putBackLater({ say: "Make this full screen" }, say, { script }))();
  assert.deepEqual(said, ["Leave full screen"]); assert.equal(ran.length, 2);
  let level = 0.4; const op = async (n, { step }) => { if (n !== "brightness") return null; level += step; return { now: level }; }, back = await putBackLater({ say: "Turn brightness up" }, say, { script, op });
  level = 0.9; await back(); assert.ok(Math.abs(level - 0.4) < 0.001);
});

test("the Dock and the windows of test files are put back, and nothing of the person's", async () => {
  const ran = [], script = async (s) => { ran.push(s); return ""; }, keys = [], closed = [];
  let hidden = "0"; const run = async () => hidden;
  let shown = [{ app: "TextEdit", title: "Letter" }]; const op = async (n, a) => { if (n === "systemkey") keys.push(a.code); if (n === "closewindows") closed.push(a.title); return { windows: shown }; }, o = { script, op, run };
  const first = await putBackLater({ say: "Hide the Dock" }, null, o);
  shown = [...shown, { app: "TextEdit", title: "test.txt" }, { app: "Mail", title: "Jarvis Test" }, { app: "Notes", title: "Mine" }];
  hidden = "1"; await first();
  assert.deepEqual(keys, [2]); assert.deepEqual(closed, [], "the next test may need it");
  await (await putBackLater({ say: "Undo that" }, null, o))();
  assert.deepEqual(closed, ["test.txt"]);
});

test("\"it\" in the next test means what the last one made", async () => {
  const seen = [], runs = fakeRuns((w) => (/^Check only/.test(w) ? [true, "PASS yes"] : [true, "Made the note."])), start = runs.start;
  runs.start = (w, o) => { seen.push(o.context.suite); return start(w); };
  const run = new SuiteRun(runs, { dir: tmpdir(), rules: "Only mine." }, "x");
  await run.one({ ...T, say: "Make a note called Jarvis Test" }); await run.one({ ...T, say: "Add milk to it" });
  assert.equal(seen[0], "Only mine."); assert.match(seen[1], /just before this one was "Make a note called Jarvis Test".*Only mine\./s);
});

test("the code of a recipe goes on the clipboard, not through the agent", () => {
  const [p] = parseRecipes("# R\n\n## How to run a code painting\n1. Open the editor.\n\n## 1. Sunset\n```js\nfunction draw() {}\n```\nWarm.\n"), r = readRecipe(p);
  assert.equal(r.code, "function draw() {}\n"); assert.match(r.how, /Open the editor/); assert.doesNotMatch(r.text, /function draw/); assert.match(r.text, /Warm/);
  assert.equal(readRecipe({ text: "## 3. Mandala\nTwelve strokes.", how: "x" }).how, "");
});

test("what may lock the Mac runs last, and what failed behind a lock screen runs again", () => {
  const row = (id, say) => `| ${id} | T | ${say} | P | Direct |`;
  assert.deepEqual(parseList([row("5.4", "Start the screen saver"), row("5.5", "Hide the Dock, then show it"), row("17.2", "Turn the screen off")].join("\n")).map((t) => t.last), [true, false, true]);
  const dir = mkdtempSync(join(tmpdir(), "suite-"));
  writeFileSync(join(dir, "results.csv"), "id,test,pass or fail,seconds,method,note\n5.5,Dock,fail,4,Claude,the screen was locked.\n5.6,Speed,fail,1,direct,it is wrong\n");
  const again = new Results(dir, { goOn: true });
  assert.deepEqual([...again.done], ["5.6"]);
  again.recall([{ id: "5.6", cat: "5. System Settings", test: "Speed", say: "x" }]);
  assert.deepEqual(again.rows.map((r) => [r.id, r.pass, r.ms, r.note, r.cat]), [["5.6", false, 1000, "it is wrong", "5. System Settings"]]);
});
