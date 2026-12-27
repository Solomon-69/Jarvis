// Which document, name and folder; which two windows and sides (src/agent/desk): read from the words alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pdfWords } from "../src/agent/desk/pdf-words.js";
import { sideWords } from "../src/agent/desk/side-words.js";
import { MORE_PDFS, MORE_SIDES, PDFS, SIDES } from "./desk-variations.js";

for (const [said, want] of [...PDFS, ...MORE_PDFS]) test(`pdf: ${said}`, () => assert.deepEqual(pdfWords(said), want));
for (const [said, want] of [...SIDES, ...MORE_SIDES]) test(`sides: ${said}`, () => assert.deepEqual(sideWords(said), want));
