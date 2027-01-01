// A file whose name ends in .rtf, .docx, .doc or .odt has to be one: plain words saved under such a name cannot be opened ("The document could not be
// opened", thanks, 27 Dec 2026). macOS's own textutil writes and reads them; every other ending holds the words as they are.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { docx } from "../../docx/write.js";
import { laidOut } from "./table-widths.js";

const KINDS = { ".rtf": "rtf", ".docx": "docx", ".doc": "doc", ".odt": "odt" }, MS = 15_000;
export const isRich = (file) => Object.hasOwn(KINDS, extname(String(file)).toLowerCase());

/** A whole page written as HTML: for a page of TextEdit it is how it is to look, not words to be read as code (a table of opening hours stood there as
 * "<tr><td>", and putting it right took 30 s: c1, 28 Dec 2026). A file ending in .html keeps the code. */
export const isPage = (text) => /^\s*(?:<!doctype html\b|<(?:html|head|body|h[1-6]|table|p|div|ul|ol)\b)/i.test(String(text)) && /<\/(?:html|body|h[1-6]|table|p|div|ul|ol)>/i.test(String(text));
/** Is there a mark for a look in it: a heading, a table, bold or a colour? */
export const isMarked = (text) => /^#{1,3}\s+\S/m.test(text) || /^\s*\|.+\|\s*$/m.test(text) || /\*\*[^*]+\*\*/.test(text) || new RegExp(MARK.source, "i").test(text);
const ROW = /^\s*\|(.*)\|\s*$/, RULE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|?)+\s*$/, HEAD = /^(#{1,3})\s+(.+)$/, POINT = /^\s*[-*•]\s+(.+)$/;
// "{red: words}" are words in a colour. Without a mark for it Claude wrote a whole page of RTF by hand and ended with an old .doc after 28 s (28 Dec 2026).
const COLOURS = { red: "C00000", blue: "0050C8", green: "1E8232", orange: "D26400", purple: "7828A0", grey: "787878", gray: "787878", brown: "825028", pink: "D2328C", black: "000000" };
/** "red" or "#c00000" as six hex digits, or null. */
export const colourOf = (name) => { const s = String(name ?? "").trim().toLowerCase(), hex = /^#?([\da-f]{6})$/.exec(s); return COLOURS[s] ?? (hex ? hex[1].toUpperCase() : null); };
const MARK = new RegExp(`\\{(${Object.keys(COLOURS).join("|")}|#[\\da-f]{6}):\\s*([^{}]+)\\}`, "gi");
export const coloured = (html) => html.replace(MARK, (_, c, t) => `<font color="#${colourOf(c)}">${t}</font>`);
/** The words without their colour marks, for a file that has no colours. */
export const unmarked = (text) => String(text).replace(MARK, "$2");
/** { colour, words } of a text that is one marked place as a whole, or null. */
export const markedWhole = (text) => { const m = new RegExp(`^${MARK.source}$`, "i").exec(String(text)); return m ? { colour: m[1], words: m[2] } : null; };
export const inline = (s) => coloured(s.trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"));
const cells = (line) => ROW.exec(line)[1].split(/(?<!\\)\|/).map((c) => inline(c.replace(/\\\|/g, "|")));
/** A page written with the short marks "# title" and "| cell | cell |" as HTML; every other text as it was. A third of what Claude writes for a table in HTML
 * is tags, and each second it writes is waited for (28 Dec 2026). Only a text with a real table is taken for one: at least two rows with as many cells. */
export function fromMarks(text, { heading = false } = {}) {
  const lines = String(text).replace(/\r\n/g, "\n").split("\n"), rows = lines.filter((l) => ROW.test(l) && !RULE.test(l));
  const table = rows.length >= 2 && cells(rows[0]).length >= 2 && cells(rows[0]).length === cells(rows[1]).length;
  if (isPage(text) || (!table && !(heading && HEAD.test(lines.find((l) => l.trim()) ?? "") && lines.filter((l) => l.trim()).length > 1))) return text; // begins with a heading: a page too: "# Otter Facts" stood there with its mark (30 Dec 2026)
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], h = HEAD.exec(l);
    if (ROW.test(l)) {
      const table = [];
      for (; i < lines.length && (ROW.test(lines[i]) || RULE.test(lines[i])); i++) if (!RULE.test(lines[i])) table.push(cells(lines[i]));
      i--;
      out.push(`<table>${table.map((r, n) => `<tr>${r.map((c) => (n ? `<td>${c}</td>` : `<th>${c}</th>`)).join("")}</tr>`).join("")}</table>`);
    } else if (h) out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    else if (POINT.test(l)) {
      const list = [];
      for (; i < lines.length && POINT.test(lines[i]); i++) list.push(`<li>${inline(POINT.exec(lines[i])[1])}</li>`);
      i--; out.push(`<ul>${list.join("")}</ul>`);
    } else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  return out.join("\n");
}
const BARE = '<style>body{font-family:Helvetica;font-size:12pt}h1{font-size:18pt}td,th{border:1px solid #999;padding:5px;text-align:left}</style>';
const whole = (raw) => { const html = /<style\b|\bstyle=|\bborder=/i.test(raw) ? raw : /<head\b[^>]*>/i.test(raw) ? raw.replace(/<head\b[^>]*>/i, (m) => m + BARE) : /<html\b[^>]*>/i.test(raw) ? raw.replace(/<html\b[^>]*>/i, (m) => m + BARE) : `<html>${BARE}<body>${raw}</body></html>`, t = /<html\b/i.test(html) ? html : `<html><body style="font-family: Helvetica; font-size: 12pt">${html}</body></html>`; return /<meta[^>]+charset/i.test(t) ? t : t.replace(/<html\b[^>]*>/i, (m) => `${m}<meta charset="utf-8">`); };

/** The words in a file, or null when it cannot be read. */
export async function textIn(file, run) {
  if (!existsSync(file)) return null;
  try {
    if (!isRich(file)) return readFileSync(file, "utf8");
    const r = await run("/usr/bin/textutil", ["-convert", "txt", "-encoding", "UTF-8", "-stdout", file], { timeout: MS });
    return String(r?.stdout ?? r ?? "");
  } catch { return null; }
}

const ROOM = 240; // twentieths of a point
/** textutil makes a column exactly as wide as its longest word, and TextEdit then breaks that word: "Danub-e" (L08, 28 Dec 2026). A little more for each. */
const roomy = (rtf) => rtf.replace(/\\clwWidth(\d+)/g, (_, w) => `\\clwWidth${Number(w) + ROOM}`);
export async function writeText(file, text, run, like = text) {
  if (!isRich(file)) return writeFileSync(file, text, "utf8");
  if (/\.docx$/i.test(file) && isPage(text) && /<table\b/i.test(text)) return writeFileSync(file, docx(text)); // textutil makes lines of a table
  const dir = mkdtempSync(join(tmpdir(), "jarvis-text-")), page = isPage(text), plain = join(dir, page ? "text.html" : "text.txt");
  try {
    writeFileSync(plain, page ? whole(text) : text, "utf8");
    await run("/usr/bin/textutil", ["-convert", KINDS[extname(file).toLowerCase()], ...(page ? ["-format", "html"] : ["-font", "Helvetica", "-fontsize", "12"]), "-inputencoding", "UTF-8", plain, "-output", file], { timeout: MS });
    if (page && extname(file).toLowerCase() === ".rtf") writeFileSync(file, laidOut(roomy(readFileSync(file, "latin1")), text, like), "latin1");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
