import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changeText, mayChange } from "../src/agent/native-tools/change-text.js";

const home = mkdtempSync(join(tmpdir(), "jv-change-")), at = (n) => join(home, n), put = (n, t) => writeFileSync(at(n), t), says = (n) => readFileSync(at(n), "utf8");
const go = async (path, changes, said = "", more = {}) => (await changeText({ path, changes, ...more }, { home, said })).text;

test("only somebody who asked for a change, or goes on from one, has their file changed", async () => {
  put("a.txt", "tomato\nsow: 4/7\n");
  assert.match(await go("~/a.txt", [{ from: "4/7", to: "7 April" }], "What does the card say?"), /^error: .*did not ask/);
  assert.match(await go("~/a.txt", [{ from: "4/7", to: "7 April" }], "Do the same for the others"), /^error/, "nothing went before it");
  assert.match(await go("~/a.txt", [{ from: "4/7", to: "7 April" }, { from: "", to: "Checked: yes" }], "Change the dates and add a last line"), /^ok/);
  assert.equal(says("a.txt"), "tomato\nsow: 7 April\nChecked: yes\n");
  put("b.txt", "bean"); assert.match(await go("~/b.txt", [{ from: "bean", to: "Bean" }], "Do the same for the other nine."), /^ok/);
  put("c.txt", "leek"); assert.match(await go("~/c.txt", [{ from: "leek", to: "Leek" }], "Now the same but don't change the last one"), /^error/);
  assert.equal(mayChange("the others too", Date.now() + 16 * 60_000), false);
  assert.match(await go("~/a.txt", [], "", { undo: true }), /^ok/); assert.equal(says("a.txt"), "tomato\nsow: 4/7\n");
});

test("a place that is not there or not clear changes nothing; line ends and letters stay", async () => {
  put("d.txt", "one\r\ntwo two\r\n");
  assert.match(await go("~/d.txt", [{ from: "one", to: "1" }, { from: "three", to: "3" }], "change it"), /“three” does not stand/); assert.match(await go("~/d.txt", [{ from: "two", to: "2" }], "change it"), /stands 2 times/);
  assert.equal(says("d.txt"), "one\r\ntwo two\r\n");
  assert.match(await go("~/d.txt", [{ from: "two", to: "2", all: true }, { from: "", to: "end\nof it" }], "change it"), /^ok/); assert.equal(says("d.txt"), "one\r\n2 2\r\nend\r\nof it\r\n");
  writeFileSync(at("w.txt"), Buffer.from([0x4c, 0xfc, 0x62])); assert.match(await go("~/w.txt", [{ from: "L", to: "l" }], "change it"), /not written in UTF-8/);
  put("d2.txt", "x"); await go("~/d2.txt", [{ from: "x", to: "y" }], "change it"); put("d2.txt", "the user's"); assert.match(await go("~/d2.txt", [], "", { undo: true }), /^error/); assert.equal(says("d2.txt"), "the user's");
  for (const p of ["~/.zshrc", "~/a.sh", "/etc/hosts", "~/none.txt"]) assert.match(await go(p, [{ from: "a", to: "b" }], "change it").catch((e) => `error: ${e.message}`), /^error/, p);
});

test("many files of a folder are changed in one call, each its own way or all the same; one that does not fit is named and the rest is done", async () => {
  for (const [n, t] of [["p1.txt", "bean 4/7"], ["p2.txt", "leek 5/1"], ["p3.txt", "kale"]]) put(n, t);
  const many = async (args, said) => (await changeText({ path: "~", ...args }, { home, said })).text;
  assert.match(await many({ files: [{ file: "p1.txt", changes: [{ from: "4/7", to: "7 April" }] }] }, "What do they say?"), /^error: none/); assert.equal(says("p1.txt"), "bean 4/7");
  const r = await many({ files: [{ file: "p1.txt", changes: [{ from: "bean 4/7", to: "Bean 7 April" }] }, { file: "p2.txt", changes: [{ from: "leek 5/1", to: "Leek 1 May" }] }, { file: "p3.txt", changes: [{ from: "cabbage", to: "Cabbage" }] }], changes: [{ from: "", to: "Checked: yes" }] }, "Change the cards");
  assert.match(r, /^ok: changed 2 of 3 files\nNOT changed:\np3\.txt: error: “cabbage” does not stand/); assert.match(r, /## p1\.txt\nBean 7 April\nChecked: yes/);
  assert.equal(says("p2.txt"), "Leek 1 May\nChecked: yes\n"); assert.equal(says("p3.txt"), "kale");
  assert.match(await many({ names: ["p1.txt", "p2.txt"], changes: [{ from: "yes", to: "no" }] }, "Write no instead"), /^ok: changed 2 of 2/); assert.equal(says("p1.txt"), "Bean 7 April\nChecked: no\n");
  assert.match(await many({ names: ["p1.txt", "p2.txt"], undo: true }, "undo"), /^ok: put back 2 of 2/); assert.equal(says("p1.txt"), "Bean 7 April\nChecked: yes\n");
});
