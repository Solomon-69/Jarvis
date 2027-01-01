import { test } from "node:test";
import assert from "node:assert/strict";
import { folderWords } from "../src/agent/folder-words.js";
import { placeInWords } from "../src/agent/instant.js";

test("an uh before a folder's name does not become part of it", () => {
  const name = (t) => folderWords(t)?.name;
  assert.equal(name("Make a folder on the desktop called A Holiday Plans."), "Holiday Plans");
  assert.equal(name("Make a folder on the desktop called uh Budget."), "Budget");
  for (const keep of ["A Star Is Born", "A Class", "A Big Plus", "Holiday Plans", "Anna's Recipes"]) assert.equal(name(`Make a folder called ${keep}`), keep);
});

test("a place is said in words, not as a path", () => {
  assert.equal(placeInWords("The folder ~/Desktop/Holiday Plans is made."), "The folder “Holiday Plans” is made on your desktop.");
  assert.equal(placeInWords("Made ~/Desktop/Plans/ideas.txt."), "Made “ideas.txt” in the folder “Plans”.");
  assert.equal(placeInWords("Moved to ~/Documents/a.pdf."), "Moved to “a.pdf” in your Documents.");
  for (const same of ["Found 2. First: ~/a/b.txt, ~/c/d.txt.", "Safari is open."]) assert.equal(placeInWords(same), same);
});
