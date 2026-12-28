import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { runMac } from "../src/agent/native-tools/mac.js";
import { runMacFiles } from "../src/agent/native-tools/mac-files.js";
import { forgetSubject, setSubject, subject } from "../src/agent/subject.js";

const mac = { skip: process.platform !== "darwin" };
// The tools stay inside the home folder, so the test has a folder of its own there.
const home = () => { const d = mkdtempSync(join(homedir(), ".jarvis-unit-")); setSubject({ folder: d }); return d; };

test("a file goes to the bin through the helper, and comes back", mac, async () => {
  const d = home(), bin = join(d, "bin"), f = join(d, "a.txt"), asked = [];
  try {
    mkdirSync(bin); writeFileSync(f, "x");
    const rt = { executor: { op: async (op, args) => { asked.push(op); renameSync(args.path, join(bin, "a.txt")); return { path: join(bin, "a.txt") }; } } };
    assert.match((await runMacFiles({ do: "bin", path: f }, { rt })).text, /^ok: a\.txt is in the bin/);
    assert.equal(existsSync(f), false);
    assert.match((await runMacFiles({ do: "put_back" }, { rt })).text, /^ok: a\.txt is back/);
    assert.equal(existsSync(f), true); assert.deepEqual(asked, ["trash"]);
    assert.match((await runMacFiles({ do: "bin", path: f }, {})).text, /^error: Jarvis's helper is not running/);
  } finally { rmSync(d, { recursive: true }); forgetSubject(); }
});

test("the file that is about a word comes before the long one that mentions it", mac, async () => {
  const d = home();
  try {
    writeFileSync(join(d, "list.md"), `${"many other words ".repeat(400)} banana`); writeFileSync(join(d, "note.txt"), "banana bread");
    assert.match((await runMacFiles({ do: "search", query: "banana", inside: true })).text, /First: .*note\.txt/);
    assert.equal(subject("file"), join(d, "note.txt"));
  } finally { rmSync(d, { recursive: true }); forgetSubject(); }
});

test("\"this picture\" is never the text file that came last", mac, async () => {
  const d = home(), made = [], run = async (cmd, args) => { if (cmd.endsWith("sips")) { made.push(args); writeFileSync(args.at(-1), "x"); } return ""; };
  try {
    writeFileSync(join(d, "note.txt"), "x"); writeFileSync(join(d, "cat.png"), "x"); setSubject({ file: join(d, "note.txt"), folder: d });
    assert.match((await runMacFiles({ do: "picture", path: "this png", format: "jpg" }, { run })).text, /^ok: Made .*cat\.jpg/);
    assert.equal(made.length, 1);
  } finally { rmSync(d, { recursive: true }); forgetSubject(); }
});

test("windows are placed by the helper, never by a script macOS would ask about", mac, async () => {
  const asked = [], rt = { executor: { op: async (op, a) => { asked.push(op === "tidy" ? [op, ...a.apps, a.force] : [op, a.app, a.place]); return op === "tidy" ? { placed: Object.fromEntries(a.apps.map((x) => [x, [0, 0, 1, 1]])), left: {} } : {}; } } };
  assert.match((await runMac({ do: "arrange", left: "Safari", right: "Notes" }, { rt })).text, /^ok: Safari is on the left/);
  assert.deepEqual(asked, [["tidy", "Safari", "Notes", true]]); // both in one go
});

test("a file is copied, and the answer is no error", mac, async () => {
  const d = home();
  try { writeFileSync(join(d, "a.txt"), "x"); assert.match((await runMacFiles({ do: "copy", path: join(d, "a.txt") })).text, /^ok: Made .*a copy\.txt\.$/); assert.equal(existsSync(join(d, "a copy.txt")), true); }
  finally { rmSync(d, { recursive: true }); forgetSubject(); }
});
