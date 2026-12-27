// A folder that is spoken of goes along with the task (src/rules/said-folders.js).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { saidFolders } from "../src/rules/said-folders.js";

const home = mkdtempSync(join(tmpdir(), "said-"));
for (const f of ["Documents/Jobs for the bakery", "Documents/Mum's seventieth", "Documents/Lake trip", "Documents/Lake trip 2025", "Desktop/Fotos", "Documents/Work"]) mkdirSync(join(home, f), { recursive: true });
writeFileSync(join(home, "Documents/Jobs for the bakery/reference.rtf"), "x"); writeFileSync(join(home, "Documents/Jobs for the bakery/.hidden"), "x");
const names = (said) => saidFolders(said, { home }).map((f) => basename(f.path));

test("the folder is found by its name, before or after the word, and also misheard", () => {
  for (const [said, want] of [["Open the reference in the folder jobs for the bakery, in my documents.", "Jobs for the bakery"], ["In my documents there's a folder called Mum70th, with a letter", "Mum's seventieth"], ["Put it into the lake trip folder", "Lake trip"], ["What's in the photos folder? No, the folder fotos", "Fotos"]]) assert.equal(names(said)[0], want, said);
  assert.deepEqual(saidFolders("Open the reference in the folder jobs for the bakery", { home })[0].holds, ["reference.rtf"]);
});
test("nothing goes along when no folder was named, or none is like it", () => {
  for (const said of ["Open the lake trip page", "Make a new folder called Violin lessons on my desktop", "Which folder is the biggest?", "", "I work in the bakery"]) assert.deepEqual(names(said), [], said);
});
