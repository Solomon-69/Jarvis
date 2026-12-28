import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { changeText } from "../src/agent/native-tools/change-text.js";
import { runMore } from "../src/agent/native-tools/files-more.js";
import { parts } from "../src/agent/native-tools/office-text.js";
import { changeWord, wordText } from "../src/agent/native-tools/word-change.js";
import { pageHtml } from "../src/agent/native-tools/pdf-pages.js";
import { zip } from "../src/slides/zip.js";

const mac = { skip: process.platform !== "darwin" }, P = (...t) => `<w:p><w:pPr><w:b/></w:pPr>${t.map((x) => `<w:r><w:rPr><w:i/></w:rPr><w:t>${x}</w:t></w:r>`).join("")}</w:p>`;
const word = (...p) => Buffer.from(zip([["word/document.xml", `<w:document><w:body>${p.join("")}<w:sectPr/></w:body></w:document>`], ["word/media/a.png", Buffer.from([1, 2, 255, 0])]]));

test("a place cut into pieces is found, the pieces keep their look, everything else stays", () => {
  const r = changeWord(word(P("Fee until 15 ", "Jan", "uary", " 2027 &amp; on"), P("Bye")), [{ from: "15 January", to: "20 February <new>" }, { from: "", to: "Last line" }]);
  assert.equal(r.text, "Fee until 20 February <new> 2027 & on\nBye\nLast line"); assert.equal(r.buf.includes(Buffer.from([1, 2, 255, 0])), true);
  const two = word(P("tea and tea"), P("te", "a")); assert.match(changeWord(two, [{ from: "tea", to: "tea leaf" }]).error, /stands 3 times/); assert.equal(changeWord(two, [{ from: "tea", to: "tea leaf", all: true }]).text, "tea leaf and tea leaf\ntea leaf");
  assert.match(changeWord(two, [{ from: "tea and", to: "x" }, { from: "milk", to: "y" }]).error, /“milk” does not stand/);
});

test("a Word file and a web page are written and changed without opening an app, and put back", mac, async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))), text = "# Zoë's news\n\nThe fee is due by 15 January.\n\n- one\n- two", said = "Change the date";
  assert.match((await runMore("write", { path: "~/News.docx", text }, { home })).text, /^ok: made/); assert.match((await runMore("write", { path: "~/News.html", text: "<html><p>due 15 January</p></html>" }, { home })).text, /^ok: made/);
  assert.match(wordText(readFileSync(join(home, "News.docx"))), /^Zoë's news\n+The fee is due by 15 January\./);
  const r = (await changeText({ path: "~", names: ["News.docx", "News.html"], changes: [{ from: "15 January", to: "20 January" }] }, { home, said })).text; assert.match(r, /^ok: changed 2 of 2/);
  assert.match(execFileSync("/usr/bin/textutil", ["-convert", "txt", "-stdout", join(home, "News.docx")], { encoding: "utf8" }), /due by 20 January\./); assert.match(readFileSync(join(home, "News.html"), "utf8"), /20 January/);
  await changeText({ path: "~/News.docx", undo: true }, { home, said }); assert.match(wordText(readFileSync(join(home, "News.docx"))), /15 January/);
  writeFileSync(join(home, "Bad.docx"), "no zip"); assert.match((await runMore("change", { path: "~/Bad.docx", changes: [{ from: "a", to: "b" }] }, { home })).text, /^error/);
});

test("words are put in a colour: only they, in a run cut in up to three, with their look in Word's order", () => {
  const one = Buffer.from(zip([["word/document.xml", '<w:document><w:body><w:p><w:r><w:rPr><w:b/><w:color w:val="C00000"/><w:sz w:val="24"/></w:rPr><w:t>The digger is loud</w:t></w:r></w:p></w:body></w:document>']]));
  const doc = (r) => { assert.equal(r.error, undefined); return parts(r.buf).get("word/document.xml")(); };
  const r = changeWord(one, [{ from: "digger", color: "blue" }]), x = doc(r); assert.equal(r.text, "The digger is loud"); assert.equal(x.match(/<w:r>/g).length, 3);
  assert.match(x, /<w:b\/><w:color w:val="0050C8"\/><w:sz w:val="24"\/><\/w:rPr><w:t xml:space="preserve">digger</); assert.equal(x.match(/C00000/g).length, 2);
  assert.match(doc(changeWord(one, [{ from: "loud", to: "{green: very loud}" }])), /1E8232"\/><w:sz w:val="24"\/><\/w:rPr><w:t xml:space="preserve">very loud</);
  assert.match(changeWord(word(P("The dig", "ger comes")), [{ from: "digger", color: "#112233" }]).text, /^The digger comes$/); assert.match(changeWord(one, [{ from: "loud", color: "loudish" }]).error, /no colour/);
});

test("{red: words} are red in a Word file made from text, also in a table; other braces stay", mac, async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-"))), text = "# Letter\n\nThe same. {red: Only in the first & last one.}\n{Name} stays";
  assert.match(pageHtml(text), /The same\. <font color="#C00000">Only in the first &amp; last one\.<\/font>.*\{Name\} stays/); assert.match(pageHtml("| a | b |\n| {blue: c} | d |"), /<td><font color="#0050C8">c<\/font><\/td>/);
  assert.match((await runMore("write", { path: "~/L.docx", text }, { home })).text, /^ok: made/); const buf = readFileSync(join(home, "L.docx")); assert.doesNotMatch(wordText(buf), /red:/);
  assert.match(execFileSync("/usr/bin/textutil", ["-convert", "html", "-stdout", join(home, "L.docx")], { encoding: "utf8" }), /color: #[bc][\da-f]0{3}[\da-f]\b/i);
  const r = await changeText({ path: "~/L.docx", changes: [{ from: "Only in the first", color: "blue" }] }, { home, said: "Blue for the first" }); assert.match(r.text, /^ok: changed/);
  assert.match(execFileSync("/usr/bin/textutil", ["-convert", "html", "-stdout", join(home, "L.docx")], { encoding: "utf8" }), /color: #[01][\da-f][45][\da-f][bc][\da-f]\b/i);
});

test("code under the name of a text file is sent back with the short way", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "home-")));
  for (const text of ["{\\rtf1\\ansi hello}", "<html><body><p>hello</p></body></html>"]) assert.match((await runMore("write", { path: "~/a.txt", text }, { home })).text, /^error: that is code.*\{red:/);
  assert.match((await runMore("write", { path: "~/a.txt", text: "a < b and {red} stays" }, { home })).text, /^ok/);
});
