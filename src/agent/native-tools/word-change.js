// Words changed inside a Word file without opening it: only the words themselves are replaced, so its look, pictures and tables stay as they are.
// Word cuts a sentence into pieces at will ("15 " + "January"), so a place is looked for in the whole paragraph and written into the piece it begins in.
import { zip } from "../../slides/zip.js";
import { parts, plain } from "./office-text.js";
import { colourOf, markedWhole } from "./rich-text.js";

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

const RUN = /<w:r(?:\s[^>]*)?>(?:(?!<\/w:r>)[\s\S])*<\/w:r>/g, LATER = /<w:(?:spacing|w|kern|position|sz|szCs|highlight|u|effect|bdr|shd|fitText|vertAlign|rtl|cs|em|lang|eastAsianLayout|specVanish|oMath|rPrChange)\b/;
/** A run in this colour; Word wants the parts of its look in a fixed order. */
function inColour(run, hex) {
  const mark = `<w:color w:val="${hex}"/>`, look = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(run);
  if (!look) return run.replace(/<w:rPr\/>/, "").replace(/^<w:r(?:\s[^>]*)?>/, (m) => `${m}<w:rPr>${mark}</w:rPr>`);
  const rest = look[1].replace(/<w:color\b[^>]*\/>/g, ""), at = rest.search(LATER);
  return run.replace(look[0], () => `<w:rPr>${at < 0 ? rest + mark : rest.slice(0, at) + mark + rest.slice(at)}</w:rPr>`);
}
/** One paragraph with every place that says `part` in a colour: a run that is only partly meant is cut in up to three. */
function paint(p, part, hex) {
  const all = wordsOf(p), hits = []; for (let at = all.indexOf(part); at >= 0; at = all.indexOf(part, at + part.length)) hits.push([at, at + part.length]);
  let start = 0;
  return p.replace(RUN, (run) => {
    const pieces = [...run.matchAll(PIECE)], s = pieces.map((m) => plain(m[1])).join(""), from = start; start += s.length;
    const mine = hits.map(([a, b]) => [Math.max(a - from, 0), Math.min(b - from, s.length)]).filter(([a, b]) => a < b);
    if (!mine.length) return run;
    if (pieces.length > 1) return inColour(run, hex); // a line break or a picture between the words: not cut
    const say = (a, b, on) => { if (a >= b) return ""; const r = run.replace(PIECE, () => `<w:t xml:space="preserve">${xml(s.slice(a, b))}</w:t>`); return on ? inColour(r, hex) : r; };
    let done = 0, out = ""; for (const [a, b] of mine) { out += say(done, a, false) + say(a, b, true); done = b; } return out + say(done, s.length, false);
  });
}

/** The words of a Word file, a line for each paragraph. */
export const wordText = (buf) => { const doc = parts(buf).get("word/document.xml"); if (!doc) throw new Error("this is no Word file"); return (doc().match(PARAGRAPH) ?? []).map(wordsOf).join("\n"); };

/** { buf, text } with the changes made, or { error }. Nothing is changed unless every place is there and clear. */
export function changeWord(buf, changes) {
  const files = parts(buf), said = new Map([...files.keys()].filter((n) => TOLD.test(n)).map((n) => [n, files.get(n)()]));
  if (!said.has("word/document.xml")) throw new Error("this is no Word file");
  for (const c of changes) {
    const whole = markedWhole(c.to ?? ""), { from, all } = c, to = whole?.words ?? c.to ?? from, wish = c.color ?? c.colour ?? whole?.colour, hex = wish ? colourOf(wish) : null;
    if (wish && !hex) return { error: `“${wish}” is no colour I know: red, blue, green, orange, purple, grey, brown, pink, black or #rrggbb` };
    if (/\n/.test(from) || (from && /\n/.test(to))) return { error: "in a Word file a change stays inside one paragraph: one change for each" };
    if (!from) {
      const more = to.replace(/\n+$/, "").split(/\r?\n/).map((l) => `<w:p><w:r>${hex ? `<w:rPr><w:color w:val="${hex}"/></w:rPr>` : ""}<w:t xml:space="preserve">${xml(l)}</w:t></w:r></w:p>`).join(""), doc = said.get("word/document.xml"), end = doc.lastIndexOf("</w:body>"), section = doc.lastIndexOf("<w:sectPr"), at = section > doc.lastIndexOf("</w:p>") ? section : end;
      if (at < 0) return { error: "no end of the text was found" }; said.set("word/document.xml", doc.slice(0, at) + more + doc.slice(at)); continue;
    }
    const n = [...said.values()].flatMap((x) => (x.match(PARAGRAPH) ?? []).map((p) => times(wordsOf(p), from))).reduce((a, b) => a + b, 0);
    if (!n) return { error: `“${from.slice(0, 80)}” does not stand in it` };
    if (n > 1 && all !== true) return { error: `“${from.slice(0, 80)}” stands ${n} times in it: give more of the words around it, or all: true` };
    for (const [name, x] of said) said.set(name, x.replace(PARAGRAPH, (p) => { if (!wordsOf(p).includes(from)) return p; const q = to === from ? p : inParagraph(p, from, to); return hex && to ? paint(q, to, hex) : q; }));
  }
  const out = Buffer.from(zip([...files].filter(([n]) => !n.endsWith("/")).map(([n, read]) => [n, said.get(n) ?? read.raw()])));
  return { buf: out, text: wordText(out) };
}
