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

test("a folder that is only pointed at has no name: Claude knows which one", () => {
  for (const said of ["Save the page as a PDF called Allotment Costs in the same folder as the letters.", "Save it as a PDF in that folder", "Save the note as a PDF next to the letters", "Save it as a PDF in the folder with the letters", "Save the page as a PDF called Rent in the folder where the bills are", "Export this as a PDF in the other folder", "Put it as a PDF beside the original"]) assert.equal(pdfWords(said), null, said);
  assert.deepEqual(pdfWords("Save it as a PDF in the folder Letters"), { folder: { named: "Letters" } });
  assert.deepEqual(pdfWords("Save it as a PDF in the holiday folder on my desktop"), { folder: { named: "holiday", in: "~/Desktop" } });
});

test("a reason at the end changes nothing", async () => {
  const { sideWords } = await import("../src/agent/desk/side-words.js");
  assert.deepEqual(sideWords("And put the page on the left and Safari on the right, so she can check it."), { left: { name: "page" }, right: { name: "Safari" } });
  assert.deepEqual(pdfWords("Save this as a PDF called Rent so that I can print it"), { name: "Rent" });
  assert.equal(pdfWords("Save this as a PDF, and send it to Ivo so he can print it"), null);
});
