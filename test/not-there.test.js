// A file that is not there is looked for everywhere at once, and the answer says what was searched (src/rules/not-there.js).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notAnywhere } from "../src/rules/not-there.js";
import { runMore } from "../src/agent/native-tools/files-more.js";

const home = mkdtempSync(join(tmpdir(), "gone-")), G = join(home, "Documents", "Garden club"), none = async () => "";
mkdirSync(join(G, "Old", "Deep"), { recursive: true });
writeFileSync(join(G, "Members.txt"), "Ann, Ben"); writeFileSync(join(G, "Old", "Deep", "Party guests.txt"), "x"); writeFileSync(join(G, "Minutes.txt"), "The camp needs a kitchen."); writeFileSync(join(G, "My passwords.txt"), "camp kitchen 1234");

test("nothing like it anywhere: says so, and that no search is left", async () => {
  const t = await notAnywhere(join(G, "Zebra race.txt"), { home, run: none });
  assert.match(t, /^error: file not found: ~\/Documents\/Garden club\/Zebra race\.txt\. Searched already: every name in ~\/Documents\/Garden club and below; every name in the home folder; the plain texts/);
  assert.match(t, /\. It is not in the home folder: search no further and tell the user now$/);
});
test("in a folder further down, or misheard: named first, and no word of giving up", async () => {
  for (const n of ["Party guests.txt", "Party guest.txt"]) { const t = await notAnywhere(join(G, n), { home, run: none }); assert.match(t, /Very likely meant: ~\/Documents\/Garden club\/Old\/Deep\/Party guests\.txt/); assert.doesNotMatch(t, /not in the home folder/); }
});
test("found by Spotlight elsewhere", async () => {
  const at = join(home, "Work", "Final Zebra race plan.txt"); mkdirSync(join(home, "Work"), { recursive: true }); writeFileSync(at, "x");
  const t = await notAnywhere(join(G, "Zebra race.txt"), { home, run: async () => `${at}\n${join(home, "Library", "Zebra race.txt")}\n` });
  assert.match(t, /Very likely meant: ~\/Work\/Final Zebra race plan\.txt\./); assert.doesNotMatch(t, /Library/);
});
test("a text that speaks of it is named, never one whose name speaks of secrets", async () => {
  const t = await notAnywhere(join(G, "Camp kitchen.txt"), { home, run: none });
  assert.match(t, /Its words stand in: ~\/Documents\/Garden club\/Minutes\.txt\./); assert.doesNotMatch(t, /passwords/); assert.match(t, /If none of these is meant, it is not in the home folder/);
});
test("Spotlight is off, or the folder is not there: claims nothing that was not searched", async () => {
  const off = await notAnywhere(join(G, "Zebra race.txt"), { home, run: async () => { throw new Error("off"); } });
  assert.doesNotMatch(off, /home folder|not in the home folder/); assert.match(off, /every name in/);
  const gone = await notAnywhere(join(home, "Nowhere", "Zebra race.txt"), { home, run: none });
  assert.doesNotMatch(gone, /and below|not in the home folder/);
});
test("words that no file in the folder holds are looked for in the whole home folder in the same step", async () => {
  const at = join(home, "Work", "Yuki.txt"); mkdirSync(join(home, "Work"), { recursive: true }); writeFileSync(at, "x");
  const run = (hits) => async (_, args) => (args[1] === home ? hits : "");
  const find = async (hits, path) => (await runMore("find", { query: "Yuki", path }, { run: run(hits), home })).text;
  assert.equal(await find(at, G), "ok: no file matches “Yuki” in ~/Documents/Garden club, by name or text (Spotlight). Elsewhere: ~/Work/Yuki.txt");
  assert.equal(await find("", G), "ok: no file matches “Yuki” in ~/Documents/Garden club, by name or text (Spotlight), nor anywhere else in the home folder");
  assert.equal(await find("", undefined), "ok: no file matches “Yuki”, by name or text (Spotlight)");
});
