import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { pasteStyled, styledPage } from "../src/fast/styled.js";
import { isMarked } from "../src/agent/native-tools/rich-text.js";
import { nothingChosen } from "../src/fast/by-hand.js";

test("a heading mark is big and bold, a colour mark is a colour, a size counts for all", () => {
  const big = styledPage("{blue: # Museums in Porto}");
  assert.match(big, /font-size:28pt/); assert.match(big, /<b><font color="#0050C8">Museums in Porto<\/font><\/b>/);
  assert.match(styledPage("# {blue: Museums}", 40), /font-size:40pt"><b><font color="#0050C8">Museums/);
  assert.match(styledPage("a & b"), /font-size:12pt">a &amp; b</);
});

test("what was on the clipboard comes back, also when the paste fails", async () => {
  const calls = [], script = async (s) => { calls.push(s); return s.includes("JSON.stringify(got)") ? '[["public.png",0]]' : "ok"; }, run = async (_, a) => { writeFileSync(a.at(-1), "{\\rtf1}"); return ""; }, wait = async () => {};
  await pasteStyled("# A", 0, async () => calls.push("paste"), { run, script, wait });
  assert.equal(calls[2], "paste"); assert.match(calls[1], /public\.rtf/); assert.match(calls[3], /public\.png/);
  calls.length = 0;
  await assert.rejects(pasteStyled("# A", 0, async () => { throw new Error("no"); }, { run, script, wait }));
  assert.match(calls.at(-1), /public\.png/);
});

test("only a text with marks is a page with a look", () => {
  for (const t of ["# Title\nwords", "| a | b |\n| 1 | 2 |", "**bold**", "{red: words}"]) assert.ok(isMarked(t), t);
  for (const t of ["Dear Paul,\nthank you", "# ", "2 * 3 * 4", "{note}"]) assert.ok(!isMarked(t), t);
});

test("a page without a cursor is told apart from one with it", () => {
  const top = "13 element Description: format\n", bar = "\n33 radio button Description: Format, Help: Show or hide, Value: 1";
  assert.ok(nothingChosen(`${top}14 text Value: Nothing selected.${bar}`));
  assert.ok(!nothingChosen(`${top}14 pop up button Value: Helvetica${bar}`)); assert.ok(!nothingChosen(`33 radio button Description: Format, Value: 0`)); assert.ok(!nothingChosen(""));
});
