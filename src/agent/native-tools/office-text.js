// The words of an Excel or PowerPoint file, read from the file itself: no app is opened, nothing is unpacked onto the disk. Until 28 Dec 2026 "how much did
// she spend, look in the orders" clicked through Numbers for two minutes and then answered with a wrong sum, because the column "Sent back" was hidden.
// So what a look at the window would not show is said too: hidden columns, rows and sheets, and names with an invisible space.
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { inflateRawSync } from "node:zlib";

const LARGEST = 60e6, ROWS = 2000, CELL = 300; // so many rows are told; a list that is worked on is read whole (officeRows)
export const OFFICE = new Set([".xlsx", ".xlsm", ".pptx"]);

/** The parts of a zip file: name -> () => text (and .raw() => bytes). Read from the list at its end, as every program does. */
export function parts(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("this is not a whole Office file (or it has a password)");
  const out = new Map();
  for (let n = buf.readUInt16LE(end + 10), at = buf.readUInt32LE(end + 16); n > 0 && at + 46 <= buf.length && buf.readUInt32LE(at) === 0x02014b50; n--) {
    const how = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), name = buf.readUInt16LE(at + 28), from = buf.readUInt32LE(at + 42);
    const bytes = () => {
      const data = from + 30 + buf.readUInt16LE(from + 26) + buf.readUInt16LE(from + 28), raw = buf.subarray(data, data + size);
      return how === 0 ? raw : inflateRawSync(raw, { maxOutputLength: LARGEST });
    };
    out.set(buf.toString("utf8", at + 46, at + 46 + name), Object.assign(() => bytes().toString("utf8"), { raw: bytes }));
    at += 46 + name + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return out;
}

const NAMED = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
export const plain = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex || dec ? String.fromCodePoint(parseInt(hex ?? dec, hex ? 16 : 10)) : NAMED[name] ?? all));
export const attr = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? plain(m[1]) : null; };
export const tags = (xml, name) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, "g"))].map((m) => ({ tag: m[1] ?? "", in: m[2] ?? "" }));
/** The words of a cell or paragraph; how a word is said (rPh, in Japanese files) is no part of it. */
export const words = (xml) => tags(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ""), "t").map((t) => plain(t.in)).join("");

const letters = (n) => (n > 26 ? letters(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
const number = (ref) => [...ref.replace(/\d/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const isDate = (code) => /[dmyh]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")) && !/general/i.test(code);

/** For each style of a cell: null, or whether its number is a day ("d"), a time ("t") or both ("dt"). */
function dateStyles(xml) {
  const own = new Map(tags(xml, "numFmt").map((f) => [attr(f.tag, "numFmtId"), attr(f.tag, "formatCode") ?? ""]));
  return tags(tags(xml, "cellXfs")[0]?.in ?? "", "xf").map((x) => {
    const id = attr(x.tag, "numFmtId"), code = own.get(id), n = Number(id);
    if (code !== undefined) return isDate(code) ? `${/[dy]/i.test(code) ? "d" : ""}${/h/i.test(code) ? "t" : ""}` || "d" : null;
    return n === 22 ? "dt" : (n >= 14 && n <= 17) ? "d" : (n >= 18 && n <= 21) || (n >= 45 && n <= 47) ? "t" : null;
  });
}
function day(value, kind, since1904) {
  const at = new Date(Math.round((value + (since1904 ? 1462 : 0) - 25569) * 86400) * 1000);
  if (Number.isNaN(at.getTime())) return String(value);
  const s = at.toISOString();
  return kind === "d" ? s.slice(0, 10) : kind === "t" && value < 1 ? s.slice(11, 16) : `${s.slice(0, 10)} ${s.slice(11, 16)}`;
}

/** One sheet as lines "row | cell | cell", with what is hidden in it. */
function sheet(xml, { strings, dates, since1904 }, most = ROWS) {
  const hiddenCols = new Set(), hiddenRows = [], odd = [], rows = [];
  for (const c of tags(xml, "col")) if (/^(?:1|true)$/.test(attr(c.tag, "hidden") ?? "")) for (let i = Number(attr(c.tag, "min")); i <= Math.min(Number(attr(c.tag, "max")), 702); i++) hiddenCols.add(i);
  const all = tags(tags(xml, "sheetData")[0]?.in ?? "", "row");
  for (const [i, r] of all.slice(0, most).entries()) {
    const n = Number(attr(r.tag, "r") ?? i + 1), cells = [];
    for (const c of tags(r.in, "c")) {
      const at = attr(c.tag, "r") ? number(attr(c.tag, "r")) : cells.length + 1, type = attr(c.tag, "t"), f = tags(c.in, "f")[0], v = plain(tags(c.in, "v")[0]?.in ?? "") || (f?.in && type !== "str" ? `=${plain(f.in)} (no result yet)` : "");
      const kind = dates[Number(attr(c.tag, "s") ?? 0)];
      let s = type === "s" ? strings[Number(v)] ?? "" : type === "inlineStr" ? words(c.in) : type === "b" ? (v === "1" ? "TRUE" : "FALSE") : v !== "" && kind && (!type || type === "n") && v[0] !== "=" ? day(Number(v), kind, since1904) : v;
      if (typeof s === "string" && s && /^\s|\s$|[\u00a0\u200b\u202f\ufeff]/.test(s) && s.trim()) odd.push(`${letters(at)}${n}`);
      s = String(s).replace(/[\u200b\ufeff]/g, "").replace(/\s+/g, " ").trim();
      cells[at - 1] = s.length > CELL ? `${s.slice(0, CELL)}…` : s;
    }
    if (!cells.some(Boolean)) continue;
    if (/^(?:1|true)$/.test(attr(r.tag, "hidden") ?? "")) hiddenRows.push(n);
    rows.push({ n, cells });
  }
  const wide = Math.max(0, ...rows.map((r) => r.cells.length)), grid = rows.map((r) => Array.from({ length: wide }, (_, k) => r.cells[k] ?? "")), used = [...hiddenCols].filter((c) => rows.some((r) => r.cells[c - 1]));
  const lines = rows.map((r) => `${r.n} | ${Array.from({ length: wide }, (_, k) => r.cells[k] ?? "").join(" | ")}`);
  const notes = [used.length && `hidden in the window, but part of the list: column ${used.map((c) => `${letters(c)}${rows[0]?.cells[c - 1] ? ` “${rows[0].cells[c - 1]}”` : ""}`).join(", ")}`,
    hiddenRows.length && `hidden rows (a filter, or on purpose): ${hiddenRows.slice(0, 30).join(", ")}`, odd.length && `written with an invisible space, the same words all the same: ${odd.slice(0, 20).join(", ")}`,
    all.length > most && `only the first ${most} of ${all.length} rows are read`].filter(Boolean);
  return { lines, notes, grid, head: `row | ${Array.from({ length: wide }, (_, k) => letters(k + 1)).join(" | ")}` };
}

/** What stands in the workbook: its sheets with their part of the file, the shared words and which looks are days. */
export function bookOf(zip) {
  const has = (n) => zip.get(n)?.() ?? "", book = has("xl/workbook.xml");
  const target = new Map(tags(has("xl/_rels/workbook.xml.rels"), "Relationship").map((r) => [attr(r.tag, "Id"), attr(r.tag, "Target") ?? ""]));
  const list = tags(tags(book, "sheets")[0]?.in ?? "", "sheet").map((s) => {
    const to = target.get(attr(s.tag, "(?:\\w+:)?id")) ?? "", path = to.startsWith("/") ? to.slice(1) : `xl/${to}`;
    return { name: attr(s.tag, "name"), hidden: /hidden/i.test(attr(s.tag, "state") ?? ""), path, xml: has(path) };
  });
  return { xml: book, list, strings: tags(has("xl/sharedStrings.xml"), "si").map((s) => words(s.in)), dates: dateStyles(has("xl/styles.xml")), since1904: /date1904="(?:1|true)"/.test(book) };
}
function sheets(zip, most) { const book = bookOf(zip); return book.list.map(({ name, hidden, xml }) => ({ name, hidden, ...sheet(xml, book, most) })); }
const excel = (zip) => sheets(zip).map(({ name, hidden, lines, notes, head }) => [`# Sheet “${name}”${hidden ? " (hidden)" : ""}${lines.length ? "" : ": empty"}`, ...notes.map((n) => `(${n})`), ...(lines.length ? [head, ...lines] : [])].join("\n")).join("\n\n");

function slides(zip) {
  const nr = (n) => Number(/(\d+)\.xml$/.exec(n)[1]), said = (n) => tags(zip.get(n)?.() ?? "", "p").map((p) => words(p.in).trim()).filter(Boolean).join("\n");
  return [...zip.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => nr(a) - nr(b)).map((n) => `# Slide ${nr(n)}\n${said(n)}`).join("\n\n");
}

/** Every sheet that has rows: { name, grid }. */
export const officeSheets = (file) => sheets(parts(readFileSync(file)), Infinity).filter((s) => s.grid.length);
/** The rows of the first sheet that has any, each a list of words. */
export const officeRows = (file) => sheets(parts(readFileSync(file)), Infinity).find((s) => s.grid.length)?.grid ?? [];

/** The text of an .xlsx, .xlsm or .pptx. It throws, in plain words, when the file cannot be read. */
export function officeText(file) {
  const zip = parts(readFileSync(file)), text = extname(file).toLowerCase() === ".pptx" ? slides(zip) : excel(zip);
  if (!text) throw new Error("nothing to read was found in this file");
  return text;
}
