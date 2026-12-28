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

test("a folder is known without the word, when its name stands after in or from, with what is named inside it", () => {
  for (const f of ["Documents/Garden club/Club papers", "Documents/Garden club/Letters"]) mkdirSync(join(home, f), { recursive: true });
  for (let i = 0; i < 30; i++) writeFileSync(join(home, `Documents/Garden club/a${i}.txt`), "x"); writeFileSync(join(home, "Documents/Garden club/Party guests.txt"), "x");
  const [club, ...rest] = saidFolders("Make the seating plan from Party guests.txt in Garden club as an Excel file", { home });
  assert.equal(basename(club.path), "Garden club"); assert.equal(club.holds[0], "Party guests.txt"); assert.equal(club.holds.length + club.more, 33); assert.deepEqual(rest, []);
  assert.deepEqual(names("Make a contents page for the papers in Garden club, Club papers"), ["Garden club", "Club papers"]);
  assert.deepEqual(names("Find the bill in my documents, garden club"), ["Garden club"]); assert.deepEqual(names("Copy the files from work"), ["Work"]);
  for (const said of ["I was in work all day", "The garden club meets on Friday", "Write a letter to the garden clubs", "What's the weather in Garden City?"]) assert.deepEqual(names(said), [], said);
});
