// A clean stage for each task (28 Dec 2026): the films showed Claude behind everything, and the calculator of one task still there in the next.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ClearStage, commandRuns, downloading, namedIn } from "../src/agent/clear-stage.js";

const made = (over = {}) => { const seen = []; let t = 1e6; const s = new ClearStage({ op: async (n, a) => { seen.push({ n, keep: [...a.keep], front: a.front }); return { hidden: [], docked: ["Claude"], ms: 4 }; }, now: () => t, who: { apart: false, busy: false }, ...over }); return { s, seen, later: (ms) => { t += ms; } }; };

test("each task keeps only its own apps, and the one that goes on from it those of the task before", async () => {
  const { s, seen } = made();
  await s.for("Calculator", "Open the calculator.");
  await s.for(null, "Make a folder called Summer photos on my desktop.");
  await s.for("Safari", "Find out online when the zoo is open. Then make a page in TextEdit and save it.");
  await s.for("TextEdit", "Find out online when the zoo is open. Then make a page in TextEdit and save it.");
  await s.for("Maps", "That looks good. Please open Maps and show me the way.");
  await s.for("Microsoft Excel", "Make the duty plan as an Excel file. Open it when it is done.");
  assert.deepEqual(seen.map((x) => x.keep), [["calculator"], [], ["safari"], ["textedit"], ["maps"], ["microsoft excel"]]);
});

test("it is cleared once for an app, also while the sentence is still growing", async () => {
  const { s, seen } = made();
  await s.for("Safari", "Look up online"); await s.for("Safari", "Look up online when the zoo opens"); await s.for("safari", "Look up online when the zoo opens and what it costs");
  assert.equal(seen.length, 1);
});

test("nothing is cleared for words about the windows, for music, when it is off, or while they type somewhere else", async () => {
  const { s, seen } = made();
  await s.for("Safari", "Put Safari on the left and Mail on the right."); await s.for("Safari", "Close the other tabs."); await s.for("Music", "Play some jazz.");
  assert.equal(seen.length, 0);
  const off = made({ on: () => false }); await off.s.for("Safari", "Open Safari."); assert.equal(off.seen.length, 0);
  const who = { apart: false, busy: true, kind: "type" }, typing = made({ who }); await typing.s.for("Safari", "Open Safari."); assert.equal(typing.seen.length, 0);
  who.busy = false; await typing.s.for("Safari", "Open Safari."); assert.equal(typing.seen.length, 1);
});

test("what stands in front stays when the words are about it", async () => {
  const { s, seen } = made();
  await s.for("Notes", "Put a summary of this page into a note.");
  assert.equal(seen[0].front, true);
});

test("an app the words name is made room for before any step", async () => {
  assert.deepEqual(namedIn("Make an Excel file called Plants in my documents and open it"), ["Microsoft Excel"]);
  assert.deepEqual(namedIn("Please find out online when the zoo is open. Then make a page in TextEdit"), ["browser", "TextEdit"]);
  assert.deepEqual(namedIn("Make a folder called Winter photos on my desktop"), []);
  assert.equal(namedIn("What is Excel?"), null); assert.equal(namedIn("Turn the volume down"), null);
  const { s, seen } = made(); await s.begin("Search the web for zoos"); await s.for("com.apple.Safari", "Search the web for zoos");
  assert.deepEqual(seen.map((x) => x.keep), [["safari"]]);
});

test("what was put away is closed when the task is over, never what would lose something or is needed again", async () => {
  const closed = []; let working = true;
  const apps = [{ name: "Calculator", id: "com.apple.calculator" }, { name: "Terminal", id: "com.apple.Terminal" }, { name: "Notes", id: "com.apple.Notes" }];
  const { s } = made({ op: async () => ({ hidden: ["x"], apps, ms: 3 }), close: async (a) => (closed.push(a.name), a.name !== "Notes"), why: async (a) => (a.name === "Terminal" ? "a command is running in it" : null), working: () => working, timers: { setInterval: () => 1, clearInterval() {} } });
  await s.for("Safari", "Search the web for zoos");
  assert.deepEqual(await s.finish(), { closed: ["Calculator"], stay: ["Terminal (a command is running in it)", "Notes (it would lose something)"] });
  await s.for("Calculator", "Open the calculator"); closed.length = 0; await s.finish(); assert.ok(!closed.includes("Calculator"));
});
test("a running command and a download are seen", () => {
  assert.equal(commandRuns("ttys001 Ss /usr/bin/login\nttys001 S+ -zsh"), false); assert.equal(commandRuns("ttys001 S -zsh\nttys001 S+ node"), true);
  assert.equal(downloading(["a.pdf", "film.mp4.crdownload"]), true); assert.equal(downloading(["a.pdf"]), false);
});

test("apps that work at the same time do not hide each other", async () => {
  const { s, seen } = made(), said = "Do two things at the same time: zoom in the map and press some buttons.";
  await s.for(["com.apple.Maps", "Calculator"], said); await s.for("Calculator", said); await s.for("maps", said);
  assert.deepEqual(seen.map((x) => x.keep), [["maps", "calculator"]]);
});

test("a later step that knows no words, or names an app by its file, hides nothing of the parts", async () => {
  const { s, seen } = made();
  await s.for(["Maps", "Calculator.app"], ""); await s.for("com.apple.calculator", ""); await s.for("Maps", "");
  assert.deepEqual(seen.map((x) => x.keep), [["maps", "calculator"]]);
});

test("\"as well\" keeps the app before in sight, and one they asked to open is not closed moments later", async () => {
  let t = 1e6; const closed = [], keeps = [];
  const s = new ClearStage({ op: async (n, a) => { keeps.push([...a.keep]); return { hidden: ["Calculator"], docked: [], apps: a.keep.includes("calculator") ? [] : [{ name: "Calculator", id: "com.apple.calculator" }], ms: 4 }; }, now: () => t, who: { apart: false, busy: false }, why: async () => null, close: async (a) => { closed.push(a.name); return true; }, timers: { setInterval: () => 1, clearInterval() {} } });
  await s.for("Calculator", "Open the calculator."); t += 11_000;
  await s.for("Chess", "Open the chess app as well."); assert.deepEqual(keeps.at(-1), ["calculator", "chess"]);
  t += 11_000; await s.for("Maps", "Open Maps."); await s.finish(); assert.deepEqual(closed, []);
  t += 11 * 60_000; await s.for("Notes", "Write the shopping list down."); await s.finish(); assert.deepEqual(closed, ["Calculator"]);
});
