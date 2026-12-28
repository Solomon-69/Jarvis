// Words changed inside a Word file without opening it: only the words themselves are replaced, so its look, pictures and tables stay as they are.
// Word cuts a sentence into pieces at will ("15 " + "January"), so a place is looked for in the whole paragraph and written into the piece it begins in.
import { zip } from "../../slides/zip.js";
import { parts, plain } from "./office-text.js";

const TOLD = /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes)\.xml$/, PARAGRAPH = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, PIECE = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
const xml = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const wordsOf = (p) => [...p.matchAll(PIECE)].map((m) => plain(m[1])).join("");
const times = (s, part) => s.split(part).length - 1;

/** One paragraph with every `from` in it written as `to`. */
function inParagraph(p, from, to) {
  const pieces = [...p.matchAll(PIECE)].map((m) => plain(m[1]));
  for (let at = pieces.join("").indexOf(from); at >= 0; at = pieces.join("").indexOf(from, at + to.length)) {
    let start = 0, left = from.length, put = false;
    for (let i = 0; i < pieces.length && left > 0; i++) {
      const s = pieces[i], a = Math.max(0, at - start); start += s.length; if (a >= s.length) continue;
      const cut = Math.min(left, s.length - a); pieces[i] = s.slice(0, a) + (put ? "" : to) + s.slice(a + cut); put = true; left -= cut; at += cut;
    }
    at -= from.length;
  }
  let k = 0; return p.replace(PIECE, () => `<w:t xml:space="preserve">${xml(pieces[k++])}</w:t>`);
}

/** The words of a Word file, a line for each paragraph. */
export const wordText = (buf) => { const doc = parts(buf).get("word/document.xml"); if (!doc) throw new Error("this is no Word file"); return (doc().match(PARAGRAPH) ?? []).map(wordsOf).join("\n"); };

/** { buf, text } with the changes made, or { error }. Nothing is changed unless every place is there and clear. */
export function changeWord(buf, changes) {
  const files = parts(buf), said = new Map([...files.keys()].filter((n) => TOLD.test(n)).map((n) => [n, files.get(n)()]));
  if (!said.has("word/document.xml")) throw new Error("this is no Word file");
  for (const { from, to, all } of changes) {
    if (/\n/.test(from) || (from && /\n/.test(to))) return { error: "in a Word file a change stays inside one paragraph: one change for each" };
    if (!from) {
      const more = to.replace(/\n+$/, "").split(/\r?\n/).map((l) => `<w:p><w:r><w:t xml:space="preserve">${xml(l)}</w:t></w:r></w:p>`).join(""), doc = said.get("word/document.xml"), end = doc.lastIndexOf("</w:body>"), section = doc.lastIndexOf("<w:sectPr"), at = section > doc.lastIndexOf("</w:p>") ? section : end;
      if (at < 0) return { error: "no end of the text was found" }; said.set("word/document.xml", doc.slice(0, at) + more + doc.slice(at)); continue;
    }
    const n = [...said.values()].flatMap((x) => (x.match(PARAGRAPH) ?? []).map((p) => times(wordsOf(p), from))).reduce((a, b) => a + b, 0);
    if (!n) return { error: `“${from.slice(0, 80)}” does not stand in it` };
    if (n > 1 && all !== true) return { error: `“${from.slice(0, 80)}” stands ${n} times in it: give more of the words around it, or all: true` };
    for (const [name, x] of said) said.set(name, x.replace(PARAGRAPH, (p) => (wordsOf(p).includes(from) ? inParagraph(p, from, to) : p)));
  }
  const out = Buffer.from(zip([...files].filter(([n]) => !n.endsWith("/")).map(([n, read]) => [n, said.get(n) ?? read.raw()])));
  return { buf: out, text: wordText(out) };
}
