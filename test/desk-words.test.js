// Which document, name and folder; which two windows and sides (src/agent/desk): read from the words alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pdfWords } from "../src/agent/desk/pdf-words.js";
import { sideWords } from "../src/agent/desk/side-words.js";
import { MORE_PDFS, MORE_SIDES, PDFS, SIDES } from "./desk-variations.js";

for (const [said, want] of [...PDFS, ...MORE_PDFS]) test(`pdf: ${said}`, () => assert.deepEqual(pdfWords(said), want));
for (const [said, want] of [...SIDES, ...MORE_SIDES]) test(`sides: ${said}`, () => assert.deepEqual(sideWords(said), want));

test("the place may stand before its folder, and is no part of the name", () => {
  assert.deepEqual(pdfWords("Now save that page as a PDF called Deep Lakes, in my documents, in the folder Lake project."), { name: "Deep Lakes", folder: { named: "Lake project", in: "~/Documents" } });
  assert.deepEqual(pdfWords("Save it as a PDF named Rent on my desktop in the folder Flat"), { name: "Rent", folder: { named: "Flat", in: "~/Desktop" } });
});
