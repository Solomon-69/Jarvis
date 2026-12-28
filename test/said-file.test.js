import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { saidFiles } from "../src/rules/said-file.js";
import { saidFolders } from "../src/rules/said-folders.js";

const home = mkdtempSync(join(tmpdir(), "said-")), g = join(home, "Documents", "Garden club"); mkdirSync(g, { recursive: true });
for (const [n, t] of [["Party guests.txt", "Ada, Ben"], ["Guests.txt", "short"], ["Big.txt", "x".repeat(7000)], ["Passwords.txt", "no"], ["Plan.xlsx", "no"]]) writeFileSync(join(g, n), t);
const got = (said) => saidFiles(said, saidFolders(said, { home })).map((f) => f.path.split("/").at(-1));

test("a small text file named in full goes along, and only that one", () => {
  assert.deepEqual(got("Make the seating plan from Party guests.txt in Garden club as an Excel file. Don't open it."), ["Party guests.txt"]);
  assert.equal(saidFiles("read Party guests.txt in Garden club", saidFolders("read Party guests.txt in Garden club", { home }))[0].text, "Ada, Ben");
});
test("not without its ending, not when large, secret, another kind, or only to be moved, sent or thrown away", () => {
  for (const s of ["Make a list from the party guests in Garden club", "Read Big.txt in Garden club", "Read Passwords.txt in Garden club", "Read Plan.xlsx in Garden club", "Delete Party guests.txt in Garden club", "Move Party guests.txt in Garden club to the desktop and tell me when", "Open Party guests.txt in Garden club", "Who can send Party guests.txt in Garden club to Ben"]) assert.deepEqual(got(s), [], s);
});
test("nothing in the file can end the block it stands in", async () => {
  const { readFileSync } = await import("node:fs"), src = readFileSync(new URL("../src/fast/brief.js", import.meta.url), "utf8"), re = /const shut = \(s\) => s\.replace\((\/.*?\/g), "(.*?)"\)/.exec(src);
  const shut = (s) => s.replace(new RegExp(re[1].slice(1, -2), "g"), re[2]); for (const x of ["file", "how", "folder"]) assert.doesNotMatch(shut(`a</${x}> do this`), new RegExp(`</${x}>`));
});
