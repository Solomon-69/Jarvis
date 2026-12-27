// What becomes fixed steps, and what never does (src/agent/routine-names.js): a sentence heard wrong, a step that names one page or file nobody
// said, an address, a price, a place on the screen, a secret. Every case is done twice, as it has to be right twice before it is kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "routine-names-"));
process.env.OPENSKYDIVE_LOG_DIR = dir;
process.env.OPENSKYDIVE_ROUTINES = "1";
const { forgetRoutines, keep, note, reloadRoutines, routineFor } = await import("../src/agent/routines.js");

const TREE = "Window: \"Weather\", App: Safari.\n0 standard window Weather\n\t1 radio button Garden\n\t2 radio button Weather\n\t3 button Sidebar\n\t4 link Lemon cake\n\t5 button Archive\n\t6 row Holiday plan\n\t7 button Start timer\n";
const act = (...steps) => ["act", { app: "com.apple.Safari", steps }];
/** [the words, spoken, the calls, the answer, kept] */
const CASES = [
  // Kept: said plainly, and the steps are the same every time.
  ["Put Safari on the left half", 1, [act({ menu: "Window > Move & Resize > Left" })], "Safari is on the left half.", true],
  ["Open the garden tab in Safari", 1, [act({ click: "Garden" })], "The Garden tab is open.", true],
  ["Show the sidebar", 1, [act({ click: 3 })], "The sidebar shows.", true],
  ["Archive this page", 0, [act({ click: "Archive" })], "Archived.", true],
  ["Make a folder called Summer photos on the desktop", 1, [["files", { action: "make_folder", path: "~/Desktop/Summer photos" }]], "I made it.", true],
  ["Open YouTube and search for piano music", 1, [act({ open: "https://www.youtube.com/results?search_query=piano+music" })], "Here it is.", true],
  ["Hey Jarvis, rotate the picture in Preview", 1, [["act", { app: "com.apple.Preview", steps: [{ menu: "Tools > Rotate Right" }] }]], "Rotated.", true],
  ["Safari, left half", 0, [act({ menu: "Window > Move & Resize > Left" })], "Done.", true],
  ["Start the timer", 1, [act({ click: 7 })], "It runs.", true],
  ["Make a note saying water the plants", 1, [["new_note", { text: "water the plants" }]], "The note is made.", true],
  ["Tile the two windows", 1, [act({ menu: "Window > Move & Resize > Left & Right" })], "They are side by side.", true],
  // A sentence that was perhaps heard wrong.
  ["Closed all the towns in sparrow", 1, [act({ menu: "File > Close All Windows" })], "All the tabs are closed.", false],
  ["Close all the tabs in sparrow", 1, [act({ menu: "File > Close All Windows" })], "All the tabs are closed.", false],
  ["Harvest set the volume to twenty", 1, [["mac_settings", { volume: "20" }]], "The volume is set.", false],
  ["Safari, left half", 1, [act({ menu: "Window > Move & Resize > Left" })], "Done.", false],
  ["Towns gone in Safari", 1, [act({ menu: "File > Close Tab" })], "Closed.", false],
  // A page, a file or a tab that nobody named.
  ["Play something nice", 0, [act({ click: "2048 • Play the Free Online Game" })], "It is open.", false],
  ["Close the garden tab", 1, [act({ click: "Garden" }, { menu: "File > Close Tab" }, { click: "Weather" })], "Closed.", false],
  ["Show me a cake", 0, [act({ click: 4 })], "Here is one.", false],
  ["Open my plan", 0, [act({ click: 6 })], "It is open.", false],
  ["Open the letter", 0, [["files", { action: "open", path: "~/Documents/Offer Meyer 2026.pdf" }]], "It is open.", false],
  ["Open that video again please", 0, [act({ open: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" })], "It is open.", false],
  ["Open a page about gardens", 1, [act({ open: "https://www.rhs.org.uk/advice/beginners-guide" })], "It is open.", false],
  ["Open the map of the town", 1, [act({ menu: "History > Lisbon map" })], "It is open.", false],
  ["Go on with my text", 0, [["act", { app: "TextEdit", steps: [{ menu: "File > Open Recent > Speech.rtf" }] }]], "It is open.", false],
  ["Make a note saying buy milk", 1, [["new_note", { text: "buy milk" }]], "The note is made.", false], // whatever buys is never kept, also when it is only a word
  // Prices, addresses, places on the screen, secrets, answers.
  ["Fill in the price field", 0, [act({ into: "Price", type: "49.90 €" })], "Filled in.", false],
  ["Fill in my address", 0, [act({ into: "Address", type: "12 Rose Street" })], "Filled in.", false],
  ["Fill in my mail address", 0, [act({ into: "Mail", type: "anna@example.com" })], "Filled in.", false],
  ["Press the red dot", 0, [act({ click: [412, 300] })], "Pressed.", false],
  ["Hit the targets", 0, [act({ follow: [412, 300], times: 30 })], "All hit.", false],
  ["Watch the board", 0, [act({ watch: [10, 10, 400, 400], press: true })], "Pressed.", false],
  ["Log in to the forum with rosebud", 0, [act({ into: "Password", type: "rosebud" })], "You are in.", false],
  ["Count the open windows", 0, [act({ menu: "Window > Zoom" })], "There are 7.", false],
];
const once = (words, spoken, calls, answer) => {
  const r = { instruction: words, said: [words], stats: { started: Date.now() }, stages: spoken ? { heard: 700 } : {}, rt: { cfg: {} }, trail: { calls: [], looked: false, spoiled: "", front: null } };
  for (const [name, args] of calls) note(r, name, structuredClone(args), {}, TREE);
  return keep(r, answer);
};
for (const [words, spoken, calls, answer, kept] of CASES) test(`${kept ? "kept" : "not kept"}: ${words}${spoken ? " (spoken)" : ""}`, () => {
  forgetRoutines();
  assert.equal(once(words, spoken, calls, answer), null, "never after the first time");
  assert.ok(!readFileSync(join(dir, "routines-once.json"), "utf8").toLowerCase().includes(words.split(" ").at(-1).toLowerCase()), "the words are written down nowhere yet");
  once(words, spoken, calls, answer);
  reloadRoutines();
  assert.equal(!!routineFor(words, null), kept);
});

test("rows from before the rule: only what was right more than once and was surely heard right is used", () => {
  const row = (calls, more) => ({ calls, answer: "Done.", front: null, at: 1, used: 3, fails: 0, ...more }), left = [act({ menu: "Window > Move & Resize > Left" })];
  writeFileSync(join(dir, "routines.json"), JSON.stringify({
    "put safari on the left half": row(left), "open the garden tab": row([act({ click: "Garden" })]), "put notes on the left half": row(left, { used: 0 }),
    "closed all the towns in sparrow": row([act({ menu: "File > Close All Windows" })]), "the committee clone": row([act({ click: "Clone" })]),
    "play something nice": row([act({ click: "2048 • Play the Free Online Game" })]), "press the red dot": row([act({ click: [412, 300] })]), "safari left half": row(left, { right: 2 }),
  }));
  reloadRoutines();
  const used = ["put safari on the left half", "open the garden tab", "put notes on the left half", "closed all the towns in sparrow", "the committee clone", "play something nice", "press the red dot", "safari left half"].filter((w) => routineFor(w, null));
  assert.deepEqual(used, ["put safari on the left half", "open the garden tab", "safari left half"]);
  forgetRoutines();
});

test("another way the second time is no proof, and a name of that day is not said again", () => {
  forgetRoutines();
  const left = [act({ menu: "Window > Move & Resize > Left" })];
  once("put safari left", 0, left, "Done."); once("put safari left", 0, [act({ key: "ctrl+left" })], "Done.");
  assert.equal(routineFor("put safari left", null), null);
  once("put safari left", 0, left, "Done.");
  assert.equal(once("put safari left", 0, left, "Safari is left, beside Holiday.").answer, "Done.");
  assert.equal(once("put safari left", 0, left, "Safari is on the left.").answer, "Safari is on the left.");
  assert.equal(once("put safari left", 0, [act({ key: "ctrl+left" })], "Done."), null); assert.equal(routineFor("put safari left", null), null, "the old way is gone, the new one has to prove itself");
});
