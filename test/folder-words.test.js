// One new folder, said in many ways (src/agent/folder-words.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { folderWords } from "../src/agent/folder-words.js";
import { instantPlan } from "../src/agent/instant.js";

test("the name and the place, in whatever order", () => {
  const S = { name: "Summer photos", in: "desktop" };
  for (const said of ["Make a folder called Summer photos on my desktop.", "Create a new desktop folder named Summer photos.", "I need a folder on the desktop, call it Summer photos.", "New folder on the desktop called Summer photos", "Give me a new folder on my desktop and name it Summer photos", "I'd like a folder called Summer photos on the desktop"]) assert.deepEqual(folderWords(said), S, said);
  assert.deepEqual(folderWords("Create a folder named Rent"), { name: "Rent" });
  assert.deepEqual(folderWords("Add a folder in my documents called Tax 2027"), { name: "Tax 2027", in: "documents" });
  assert.deepEqual(folderWords("Make a folder called Mum and Dad"), { name: "Mum and Dad" });
});

test("anything more than one folder with a name is for Claude", () => {
  for (const said of ["Make a folder called Rent in the folder Flat", "Make a folder called Trip and move the photos into it", "Create a folder called Bills, then open it", "Open the folder called Rent", "I need a folder on the desktop, call it what you like", "I want a folder named after my dog", "Start a new folder named Receipts to hold the receipts", "Put it in the folder called Rent", "folder called Rent", "Delete the folder named Rent", "Make a folder for each month", "Make a folder called Trip with the photos from my desktop", "Create a new desktop folder named Summer. Photos"]) assert.equal(folderWords(said), null, said);
});

test("the plan makes it at once, with the capitals as said", () => {
  const p = instantPlan("I need a folder on the desktop, call it Summer photos.", { find: () => null, os: "darwin" });
  assert.deepEqual(p.rounds.flat().map((c) => [c.name, c.args]), [["mac_files", { do: "make_folder", name: "Summer photos", in: "desktop" }]]);
});
