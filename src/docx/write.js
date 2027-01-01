// A Word file with real tables. macOS's own converter (textutil) writes every cell as a line of its own, and Pages then shows a list where a table was
// asked for (museums in Porto, 1 Jan 2027). Takes the plain HTML a page is written in here: headings, paragraphs, lists, tables, bold, italic, underline, colours.
import { zip } from "../slides/zip.js";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", ndash: "–", mdash: "—", euro: "€", hellip: "…", deg: "°", middot: "·", bull: "•" };
const plain = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, x, n) => (d ? String.fromCodePoint(Number(d)) : x ? String.fromCodePoint(parseInt(x, 16)) : NAMED[n.toLowerCase()] ?? all));
const WORDS = { red: "C00000", blue: "0050C8", green: "1E8232", orange: "D26400", purple: "7828A0", grey: "787878", gray: "787878", black: "000000", white: "FFFFFF", yellow: "FFD700" };
const colour = (v) => { const s = String(v ?? "").trim().toLowerCase(), short = /^#([\da-f])([\da-f])([\da-f])$/.exec(s); return WORDS[s] ?? (short ? short.slice(1).map((c) => c + c).join("").toUpperCase() : /^#?([\da-f]{6})$/.exec(s)?.[1].toUpperCase() ?? null); };
const styleOf = (tag, name) => new RegExp(`\\bstyle\\s*=\\s*["'](?:[^"']*[;\\s])?${name}\\s*:\\s*([^;"']+)`, "i").exec(tag)?.[1];
const half = (size) => { const m = /^\s*([\d.]+)\s*(pt|px)/i.exec(String(size ?? "")); return m ? Math.round(Number(m[1]) * (m[2].toLowerCase() === "px" ? 1.5 : 2)) : null; };

const SIZES = { h1: 44, h2: 32, h3: 26, h4: 24, h5: 22, h6: 22 }, BODY = 22, WIDE = 9360; // half points; twentieths of a point between the margins
const BLOCK = /^(?:p|div|h[1-6]|li|tr|td|th|table|ul|ol|blockquote)$/;

const run = (text, f) => `<w:r><w:rPr><w:rFonts w:ascii="Helvetica" w:hAnsi="Helvetica" w:cs="Helvetica"/>${f.bold ? "<w:b/>" : ""}${f.italic ? "<w:i/>" : ""}${f.color ? `<w:color w:val="${f.color}"/>` : ""}<w:sz w:val="${f.size ?? BODY}"/>${f.under ? '<w:u w:val="single"/>' : ""}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
const para = (runs, { head, list, tight } = {}) => `<w:p><w:pPr>${head ? `<w:pStyle w:val="Heading${head}"/>` : ""}${tight ? '<w:spacing w:before="40" w:after="40"/>' : ""}${list ? '<w:ind w:left="360" w:hanging="360"/>' : ""}</w:pPr>${runs.join("")}</w:p>`;

function grid(rows) {
  const cols = Math.max(1, ...rows.map((r) => r.length)), longest = Array.from({ length: cols }, (_, c) => Math.min(40, Math.max(6, ...rows.map((r) => r[c]?.chars ?? 0))));
  const all = longest.reduce((a, b) => a + b, 0), widths = longest.map((n) => Math.round((WIDE * n) / all));
  const cell = (c, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${c?.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/>` : ""}</w:tcPr>${c?.body || para([], { tight: true })}</w:tc>`;
  const side = (n) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${WIDE}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(side).join("")}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows.map((r) => `<w:tr>${widths.map((_, i) => cell(r[i], i)).join("")}</w:tr>`).join("")}</w:tbl>${para([])}`;
}

/** The body of the Word file for a page of HTML. */
export function bodyOf(html) {
  const source = String(html).replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "");
  const out = [], looks = [{ tag: "", f: {} }], lists = [];
  let runs = [], chars = 0, rows = null, cell = null, item = null, head = null;
  const look = () => looks.at(-1).f;
  const end = () => {
    while (runs.length && !runs.at(-1).text.trim()) runs.pop();
    if (!runs.length) return;
    const p = para(runs.map((r) => run(r.text, r.f)), { head: cell ? null : head, list: !!item, tight: !!cell });
    if (cell) cell.body += p; else if (!rows) out.push(p);
    runs = [];
  };
  const shut = () => { end(); if (cell) { cell.chars = chars; cell = null; } };
  for (const m of source.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>|([^<]+|<)/gi)) {
    if (m[4] !== undefined) {
      const text = plain(m[4].replace(/[ \t\r\n]+/g, " ")), at = runs.at(-1);
      const words = !at || at.text.endsWith(" ") ? text.replace(/^ /, "") : text;
      if (!words || (rows && !cell)) continue;
      runs.push({ text: words, f: look() }); chars += words.length;
      continue;
    }
    const closes = !!m[1], tag = m[2].toLowerCase(), raw = m[0];
    if (tag === "br") { if (runs.length) end(); else if (!cell && !rows) out.push(para([])); continue; }
    if (BLOCK.test(tag)) end();
    if (closes) {
      const i = looks.findLastIndex((l) => l.tag === tag);
      if (i > 0) looks.length = i;
      if (/^h[1-6]$/.test(tag)) head = null;
      else if (tag === "li") item = null;
      else if (tag === "ul" || tag === "ol") lists.pop();
      else if (tag === "td" || tag === "th" || tag === "tr") shut();
      else if (tag === "table" && rows) { shut(); if (rows.some((r) => r.length)) out.push(grid(rows.filter((r) => r.length))); rows = null; }
      continue;
    }
    if (/\/>$/.test(raw) || /^(?:img|hr|meta|link|col|input)$/.test(tag)) continue;
    const size = half(styleOf(raw, "font-size")), paint = colour(styleOf(raw, "color") ?? (tag === "font" ? /\bcolor\s*=\s*["']?([^"'\s>]+)/i.exec(raw)?.[1] : null));
    looks.push({ tag, f: { ...look(), ...(/^h[1-6]$/.test(tag) && { bold: true, size: SIZES[tag] }), ...(/^(?:b|strong|th)$/.test(tag) && { bold: true }), ...(/^(?:i|em)$/.test(tag) && { italic: true }), ...(tag === "u" && { under: true }), ...(size && { size }), ...(paint && { color: paint }) } });
    if (/^h[1-6]$/.test(tag)) head = Math.min(3, Number(tag[1]));
    else if (tag === "ul" || tag === "ol") lists.push({ tag, n: 0 });
    else if (tag === "li") { const l = lists.at(-1) ?? { tag: "ul", n: 0 }; item = l; l.n++; runs.push({ text: l.tag === "ol" ? `${l.n}. ` : "• ", f: look() }); }
    else if (tag === "table" && !rows) rows = [];
    else if (tag === "tr" && rows) { shut(); rows.push([]); }
    else if ((tag === "td" || tag === "th") && rows) { shut(); if (!rows.length) rows.push([]); chars = 0; cell = { body: "", chars: 0, fill: colour(styleOf(raw, "background(?:-color)?") ?? /\bbgcolor\s*=\s*["']?([^"'\s>]+)/i.exec(raw)?.[1]) ?? (tag === "th" ? "E8EEF7" : null) }; rows.at(-1).push(cell); }
  }
  end();
  return out.join("");
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', FORM = "application/vnd.openxmlformats-officedocument.wordprocessingml", LINK = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const STYLES = `${XML}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Helvetica" w:hAnsi="Helvetica" w:cs="Helvetica"/><w:sz w:val="${BODY}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[1, 2, 3].map((n) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${n === 1 ? 0 : 200}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${SIZES[`h${n}`]}"/></w:rPr></w:style>`).join("")}</w:styles>`;

/** The whole .docx as a Buffer. */
export const docx = (html) => zip([
  ["[Content_Types].xml", `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${FORM}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${FORM}.styles+xml"/></Types>`],
  ["_rels/.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${LINK}/officeDocument" Target="word/document.xml"/></Relationships>`],
  ["word/_rels/document.xml.rels", `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${LINK}/styles" Target="styles.xml"/></Relationships>`],
  ["word/styles.xml", STYLES],
  ["word/document.xml", `${XML}<w:document ${W}><w:body>${bodyOf(html)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1273" w:right="1273" w:bottom="1273" w:left="1273" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
]);
