// "Close all apps" (src/agent/native-tools/close-all.js): together, saving first, nothing thrown away, and what stays open is named.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answerFor, clearName, closeAll, closeOne, toDocuments } from "../src/agent/native-tools/close-all.js";

const box = (text, buttons, more = {}) => ({ id: text, app: "a", text, buttons, ...more });

test("each box gets the answer that loses nothing", () => {
  assert.deepEqual(answerFor(box("Do you want to keep this new document?", ["Delete", "Cancel", "Save"])), { press: "Save" });
  assert.deepEqual(answerFor(box("You have 2 documents with unsaved changes", ["Discard Changes", "Cancel", "Review Changes…"])), { press: "Review Changes…" });
  assert.deepEqual(answerFor(box("Are you sure you want to close 12 tabs?", ["Cancel", "Close 12 Tabs"])), { press: "Close 12 Tabs" });
  assert.ok(answerFor(box("A download is in progress. If you quit, it will stop.", ["Cancel", "Quit"])).stay);
  assert.ok(answerFor(box("Changes will be lost", ["Quit Anyway", "Cancel"])).stay);
  assert.ok(answerFor({ password: true }).stay);
  assert.equal(answerFor(box("?", ["Delete Everything"])), null);
});

function mac({ apps, boxes = {} }) { // a small Mac: an app quits once its boxes are answered
  const open = new Set(apps), asks = structuredClone(boxes), pressed = [];
  return { pressed, open, x: {
    op: async (op, a) => (op === "pid" ? { pid: open.has(a.app) ? 5 : 0 } : op === "save_sheet" ? { sheet: false } : {}),
    quit: async (a) => { if (!asks[a]?.length) { open.delete(a); return { state: "quit" }; } return { state: "running" }; },
    popups: async (a) => (asks[a]?.length ? [{ ...asks[a][0], app: a }] : []),
    popupPress: async (a, b, button) => { pressed.push(`${a}:${button}`); asks[a].shift(); if (!asks[a].length) open.delete(a); },
  } };
}
const found = (apps, front) => async () => JSON.stringify(apps.map((a) => ({ name: a, id: a, front: a === front })));

test("all apps at once; the one that would lose something stays and is named", async () => {
  const m = mac({ apps: ["Notes", "TextEdit", "Safari"], boxes: { TextEdit: [box("Keep this?", ["Delete", "Cancel", "Save"]), box("Keep that?", ["Delete", "Cancel", "Save"])], Safari: [box("A download is in progress", ["Quit", "Cancel"])] } });
  const why = await Promise.all(["Notes", "TextEdit", "Safari"].map((a) => closeOne(m.x, { name: a, id: a }, { savePanel: async () => false })));
  assert.equal(why[0], null); assert.equal(why[1], null); assert.match(why[2], /download/);
  assert.deepEqual([...m.open], ["Safari"]); assert.deepEqual(m.pressed, ["TextEdit:Save", "TextEdit:Save"]);
});

test("an app that answers nothing is left, and never forced", async () => {
  let t = 0; const x = { op: async () => ({ pid: 5 }), quit: async () => ({ state: "running" }), popups: async () => [] };
  assert.match(await closeOne(x, { name: "A", id: "a" }, { now: () => (t += 700), wait: async () => {} }), /does not answer/);
});

test("Finder, Jarvis and what is to be kept are not asked", { skip: process.platform !== "darwin" }, async () => {
  const m = mac({ apps: ["Notes", "Claude"] }), run = async () => found([...m.open, "com.apple.finder", "com.solomon.macpilot"])();
  const r = await closeAll({ keep: ["Claude"] }, { run, rt: { executor: m.x } });
  assert.match(r.text, /^ok: Everything is closed but Claude/); assert.deepEqual([...m.open], ["Claude"]);
});

test("new documents get clear names, and go to Documents", async () => {
  const dir = mkdtempSync(join(tmpdir(), "docs-")), other = join(dir, "icloud"), docs = join(dir, "Documents"); mkdirSync(other); mkdirSync(docs);
  const at = new Date(2026, 11, 26, 17, 5), one = clearName("TextEdit", docs, at);
  assert.equal(one, "TextEdit document 26 Dec 17.05");
  writeFileSync(join(docs, `${one}.rtf`), "x"); assert.equal(clearName("TextEdit", docs, at), `${one} (2)`);
  writeFileSync(join(other, "b.rtf"), "y");
  assert.deepEqual(await toDocuments({ id: "a" }, "b.rtf", "iCloud", { dir: docs, places: [docs, other], wait: async () => {} }), { file: "b.rtf" });
  assert.ok(existsSync(join(docs, "b.rtf")));
  assert.deepEqual(await toDocuments({ id: "a" }, "c.rtf", "Work", { dir: docs, places: [docs], wait: async () => {} }), { file: "c.rtf", place: "Work" });
});
