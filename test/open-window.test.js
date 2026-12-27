import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTextEdit } from "../src/agent/native-tools/iwork.js";

/** TextEdit as it answers: `says` what the window with the file does. */
function fake(says, { on = true, write = null } = {}) {
  const calls = [];
  return { calls, run: async (file, args) => {
    calls.push([file, args.join(" ")]);
    if (/pgrep/.test(file)) { if (!on) throw new Error("1"); return { stdout: "77" }; }
    if (/osascript/.test(file)) { if (says instanceof Error) throw says; if (says === "done") write?.(); return { stdout: `${says}\n` }; }
    return { stdout: "" };
  } };
}
const mac = { skip: process.platform !== "darwin" };
const setUp = async () => { const home = mkdtempSync(join(tmpdir(), "win-")), f = join(home, "Documents", "Unpaid bills.txt"); mkdirSync(join(home, "Documents")); const off = fake("none", { on: false }); await runTextEdit({ action: "write_document", text: "Hedge 120\nTotal 563.90", save_path: f }, { ...off, home }); return { home, f, off }; };

test("a list that is written again is put into its open window", mac, async () => {
  const { home, f, off } = await setUp();
  assert.ok(!off.calls.some(([c]) => /osascript/.test(c)));
  const on = fake("done", { write: () => writeFileSync(f, "Total 443.90") });
  assert.match((await runTextEdit({ action: "write_document", text: "Total 443.90", save_path: f }, { ...on, home })).text, /^ok: .*now holds the new text/);
  assert.equal(readFileSync(f, "utf8"), "Total 443.90");
  assert.match(on.calls.find(([c]) => /osascript/.test(c))[1], /set text of d to "Total 443\.90"/);
});
test("words somebody typed into that window are not written over", mac, async () => {
  const { home, f } = await setUp();
  assert.match((await runTextEdit({ action: "write_document", text: "Total 443.90", save_path: f }, { ...fake("typed"), home })).text, /^error: somebody has typed/);
  assert.match(readFileSync(f, "utf8"), /563\.90/);
});
test("without a way into the window the file is right and the old window is spoken of", mac, async () => {
  const { home, f } = await setUp();
  assert.match((await runTextEdit({ action: "write_document", text: "Total 443.90", save_path: f }, { ...fake(new Error("not allowed")), home })).text, /may still show the old words/);
  assert.equal(readFileSync(f, "utf8"), "Total 443.90");
});
