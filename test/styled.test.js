import { test } from "node:test";
import assert from "node:assert/strict";
import { pasteStyled, styledText } from "../src/fast/styled.js";
import { isMarked } from "../src/agent/native-tools/rich-text.js";
import { nothingChosen } from "../src/fast/by-hand.js";

test("a heading mark is big and bold, a colour mark is a colour, a size counts for all, and no line ends behind the last word", () => {
  const big = styledText("{blue: # Museums in Porto}");
  assert.match(big, /\\colortbl;\\red0\\green80\\blue200;/); assert.match(big, /\{\\f0\\fs56\\b\\cf1 Museums in Porto\}\}$/);
  assert.match(styledText("**{green: High} {red: Mountains}**", 32), /\\fs64\\b\\cf1 High\}\{\\f0\\fs64\\b\\cf0  \}\{\\f0\\fs64\\b\\cf2 Mountains/);
  assert.match(styledText("a {b} é 😀\nc"), /\\fs24\\cf0 a \\\{b\\\} \\u233\? \\u-10179\?\\u-8704\?\}\\par\n/);
});

test("what was on the clipboard comes back, also when the paste fails", async () => {
  const calls = [], script = async (s) => { calls.push(s); return s.includes("JSON.stringify(got)") ? '[["public.png",0]]' : "ok"; }, wait = async () => {};
  await pasteStyled("# A", 0, async () => calls.push("paste"), { script, wait });
  assert.equal(calls[2], "paste"); assert.match(calls[1], /public\.rtf/); assert.match(calls[3], /public\.png/);
  calls.length = 0;
  await assert.rejects(pasteStyled("# A", 0, async () => { throw new Error("no"); }, { script, wait }));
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

test("a word for the middle of a line in Pages has a longer plain word behind it, of another size when a size was asked for", () => {
  const x = styledText("**{red: Friday}**", 0, { rider: true });
  assert.match(x, /;\}\\par\n\{\\f0\\fs24\\b\\cf1 Friday\}\{\\f0\\fs24\\cf0  x{6,}\}\\par\n\}$/); assert.match(styledText("Friday", 30, { rider: true }), /\\fs60\\cf0 Friday\}\{\\f0\\fs14/);
});
