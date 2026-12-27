// A name with an accent is the same name however the Mac writes it down (src/rules/file-names.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lowName, sameName, titled } from "../src/rules/file-names.js";
import { isOwnFile, rememberWritten } from "../src/rules/own-files.js";

const ONE = "Lettre \u00e0 Madame.pdf", TWO = "Lettre a\u0300 Madame.pdf";
test("one letter or a letter with its mark", () => { assert.notEqual(ONE, TWO); assert.ok(sameName(ONE, TWO)); assert.equal(lowName("\u00c9t\u00e9"), lowName("e\u0301te\u0301")); assert.ok(!sameName("Rent", "Rents")); });
test("a file Jarvis wrote is its own under either name", () => {
  const d = mkdtempSync(join(tmpdir(), "names-")); writeFileSync(join(d, ONE), "x"); rememberWritten(join(d, TWO));
  assert.ok(isOwnFile(join(d, ONE)));
});
test("a new paper's name begins with a capital; names that are written small on purpose stay", () => {
  for (const [a, b] of [["electricity", "Electricity"], ["rent for may.pdf", "Rent for may.pdf"], ["élan.txt", "Élan.txt"], ["iPhone guide.pdf", "iPhone guide.pdf"], ["index.html", "index.html"], ["2027 plan", "2027 plan"], ["my_data", "my_data"], ["Rent", "Rent"], ["", ""]]) assert.equal(titled(a), b);
});
