// An Excel file as cells that can be changed, and written back with everything else in it as it was: colours, charts, other sheets, macros. Only cells that
// changed are written anew. Formulas that hang on a changed cell are worked out here (formula.js); what is not known loses its old result, never keeps a wrong one.
import { zip } from "../../slides/zip.js";
import { CellError, columnOf, letters, looksAt, parse, shift, work } from "./formula.js";
import { attr, bookOf, parts, plain, tags, words } from "./office-text.js";

const CELL = /<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g, ROW = /<row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/row>)/g, DATA = /<sheetData\s*\/>|<sheetData(?:\s[^>]*)?>([\s\S]*?)<\/sheetData>/;
const LOOKS = 8e6; // so many cells are looked at for one change, about 4 s; what is left then is for Excel
const LOOKS_ELSEWHERE = new Set(["OFFSET", "INDIRECT", "CELL"]); // these look at cells that do not stand in the formula
const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
export const same = (a, b) => a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b))) || (a instanceof CellError && b instanceof CellError && a.code === b.code);
const calls = (t) => [t.k === "call" ? t.v : null, ...[t.of, t.a, t.b, ...(t.args ?? [])].filter(Boolean).flatMap(calls)].filter(Boolean);

function valueIn(type, inner, strings) {
  if (type === "inlineStr") return words(inner);
  const v = tags(inner, "v")[0]; if (!v || (v.in === "" && type !== "str")) return null;
  const s = plain(v.in); return type === "s" ? strings[Number(s)] ?? "" : type === "str" ? s : type === "b" ? s === "1" : type === "e" ? new CellError(s) : Number(s);
}

/** The cells of one sheet: rows of { attrs, cells: column -> { v, f, s, raw } }. */
function sheetOf({ name, path, xml: text }, strings) {
  const data = DATA.exec(text); if (!data) throw new Error("this file is written in an unusual way: change it in Excel");
  const rows = new Map(), masters = new Map(); let n = 0;
  for (const [, attrs = "", inner = ""] of (data[1] ?? "").matchAll(ROW)) {
    n = Number(attr(attrs, "r") ?? n + 1); const cells = new Map(); let c = 0;
    for (const [raw, a = "", body = ""] of inner.matchAll(CELL)) {
      const at = attr(a, "r"); c = at ? columnOf(at.replace(/\d/g, "")) : c + 1;
      const f = tags(body, "f")[0], how = f ? attr(f.tag, "t") : null, si = how === "shared" ? attr(f.tag, "si") : null, cell = { c, r: n, s: attr(a, "s"), raw: at ? raw : raw.replace("<c", `<c r="${letters(c)}${n}"`), v: valueIn(attr(a, "t"), body, strings), si };
      if (f) {
        if (how === "dataTable" || (how === "array" && /:/.test(attr(f.tag, "ref") ?? ""))) throw new Error(`the sheet “${name}” has a formula that fills several cells: change it in Excel`);
        if (si !== null && f.in) masters.set(si, { f: plain(f.in), c, r: n });
        const m = si !== null && !f.in ? masters.get(si) : null; cell.f = m ? shift(m.f, n - m.r, c - m.c) : plain(f.in); cell.array = how === "array";
      }
      cells.set(c, cell);
    }
    rows.set(n, { attrs: attr(attrs, "r") ? attrs : ` r="${n}"${attrs}`, cells });
  }
  const merged = tags(text, "mergeCell").map((m) => attr(m.tag, "ref")).filter(Boolean), locked = tags(text, "sheetProtection").some((p) => /^(?:1|true)$/.test(attr(p.tag, "sheet") ?? ""));
  return { name, path, text, rows, merged, locked };
}

export class ExcelBook {
  constructor(buf) {
    this.zip = parts(buf); const book = bookOf(this.zip); this.dates = book.dates; this.since1904 = book.since1904; this.newParts = new Map();
    this.sheets = book.list.filter((s) => s.xml).map((s) => sheetOf(s, book.strings));
    const all = tags(tags(book.xml, "definedNames")[0]?.in ?? "", "definedName").map((d) => [(attr(d.tag, "name") ?? "").toLowerCase(), plain(d.in)]);
    this.names = new Map(all.filter(([n]) => all.filter(([m]) => m === n).length === 1)); // the same name on two sheets: which is meant is not known
  }

  sheet(name) { return name === undefined ? this.sheets.find((s) => s.rows.size) ?? this.sheets[0] : this.sheets.find((s) => s.name.toLowerCase() === String(name).toLowerCase()); }
  cell(sheet, c, r) { return sheet.rows.get(r)?.cells.get(c); }
  used(sheet) { const end = { r: 0, c: 0 }; for (const [r, row] of sheet.rows) for (const x of row.cells.values()) if (x.v !== null || x.f) { end.r = Math.max(end.r, r); end.c = Math.max(end.c, x.c); } return end; }

  /** Puts a value (v) or a formula (f) into a cell; `s`: the number of its look. */
  put(sheet, c, r, { v = null, f, s }) {
    if (!sheet.rows.has(r)) sheet.rows.set(r, { attrs: ` r="${r}"`, cells: new Map() });
    const old = this.cell(sheet, c, r);
    sheet.rows.get(r).cells.set(c, { c, r, s: s ?? old?.s ?? null, v, f, si: null, dirty: true, moved: true, fresh: f !== undefined, was: old?.v ?? null, gone: old?.si ?? null });
  }

  /** The number of a look like `s` that shows a day. */
  dayStyle(s) {
    const at = Number(s ?? 0); if (this.dates[at]) return String(at);
    const text = this.part("xl/styles.xml"), block = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(text); if (!block) return s;
    const list = block[1].match(/<xf\b[^>]*?\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g) ?? [], like = (list[at] ?? '<xf fontId="0" fillId="0" borderId="0" xfId="0"/>').replace(/\s(?:numFmtId|applyNumberFormat)="[^"]*"/g, "").replace("<xf", '<xf numFmtId="14" applyNumberFormat="1"');
    this.newParts.set("xl/styles.xml", text.replace(block[0], () => `<cellXfs count="${list.length + 1}">${list.join("")}${like}</cellXfs>`)); this.dates = [...this.dates, "d"];
    return String(list.length);
  }
  part(name) { return this.newParts.get(name) ?? this.zip.get(name)?.() ?? ""; }

  /** Works out every formula that hangs on what was changed. Gives { moved, unknown }: the cells with another result, and those only Excel can work out. */
  workOut() {
    let looks = 0; const moved = [], unknown = [], ends = new Map(this.sheets.map((s) => [s, this.used(s)])), on = (name) => { const s = this.sheet(name); if (!s) throw new CellError("#REF!"); return s; };
    const settle = (sheet, x) => {
      if (x.done || x.f === undefined) return Boolean(x.moved); if (x.busy) { x.circle = true; return true; }
      x.busy = true; const was = x.v; let hit = true;
      try {
        const tree = parse(x.f, this.names), areas = looksAt(tree);
        hit = x.fresh || x.v === null || calls(tree).some((n) => LOOKS_ELSEWHERE.has(n));
        for (const a of areas) { const s = this.sheet(a.sheet ?? sheet.name); if (!s) continue; const end = ends.get(s); looks += Math.max(0, Math.min(a.area.r2, end.r) - a.area.r1 + 1) * Math.max(1, Math.min(a.area.c2, end.c) - a.area.c1 + 1); if (looks > LOOKS) throw new Error("only Excel"); for (let r = a.area.r1; r <= Math.min(a.area.r2, end.r); r++) for (const y of s.rows.get(r)?.cells.values() ?? []) if (y.c >= a.area.c1 && y.c <= a.area.c2 && settle(s, y)) hit = true; }
        if (hit) { if (x.array || x.circle) throw new Error("only Excel"); x.v = work(tree, { sheet: sheet.name, used: (n) => ends.get(on(n)), cell: (n, c, r) => { const y = this.cell(on(n), c, r); if (!y) return null; if (y.unknown) throw new Error("only Excel"); if (y.v instanceof CellError) throw y.v; return y.v; } }); }
      } catch (e) { if (e instanceof CellError) x.v = e; else { x.v = null; x.unknown = true; } }
      x.busy = false; x.done = true; const changed = x.unknown || !same(was, x.v);
      if (changed) { x.dirty = true; x.moved = true; (x.unknown ? unknown : moved).push({ sheet, x, was }); }
      return Boolean(x.moved);
    };
    for (const s of this.sheets) for (const [, row] of [...s.rows].sort((a, b) => a[0] - b[0])) for (const x of [...row.cells.values()].sort((a, b) => a.c - b.c)) settle(s, x);
    return { moved, unknown };
  }

  /** The whole file again. */
  bytes() {
    for (const s of this.sheets) {
      const cells = [...s.rows.values()].flatMap((r) => [...r.cells.values()]), broken = new Set(cells.filter((x) => x.dirty).flatMap((x) => [x.si, x.gone]).filter((i) => i !== null && i !== undefined));
      for (const x of cells) if (broken.has(x.si)) x.dirty = true; // copies of a formula that was changed: each gets its own words
      if (!cells.some((x) => x.dirty)) continue;
      const rows = [...s.rows].sort((a, b) => a[0] - b[0]).map(([, r]) => { const list = [...r.cells.values()].sort((a, b) => a.c - b.c); return `<row${list.some((x) => x.dirty) ? r.attrs.replace(/\sspans="[^"]*"/, "") : r.attrs}>${list.map(write).join("")}</row>`; });
      this.newParts.set(s.path, this.part(s.path).replace(DATA, () => `<sheetData>${rows.join("")}</sheetData>`).replace(/<dimension\s[^>]*?\/>/, ""));
    }
    // Excel's own list of formulas is made again by Excel, and it works everything out once more as it opens the file.
    const chain = this.zip.has("xl/calcChain.xml"), book = this.part("xl/workbook.xml");
    if (chain) for (const [n, re] of [["[Content_Types].xml", /<Override\b[^>]*calcChain[^>]*?\/>/g], ["xl/_rels/workbook.xml.rels", /<Relationship\b[^>]*calcChain[^>]*?\/>/g]]) this.newParts.set(n, this.part(n).replace(re, ""));
    const calc = /<calcPr\b([^>]*?)\/>/.exec(book), full = `<calcPr${(calc?.[1] ?? "").replace(/\sfullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"/>`;
    this.newParts.set("xl/workbook.xml", calc ? book.replace(calc[0], () => full) : book.replace(/<\/definedNames>|<\/externalReferences>|<\/functionGroups>|<\/sheets>(?![\s\S]*<\/(?:definedNames|externalReferences|functionGroups)>)/, (m) => m + full));
    return zip([...this.zip].filter(([n]) => n !== "xl/calcChain.xml" && !n.endsWith("/")).map(([n, read]) => [n, this.newParts.get(n) ?? read.raw()]));
  }
}

function write(x) {
  if (!x.dirty) return x.raw;
  const at = `<c r="${letters(x.c)}${x.r}"${x.s ? ` s="${x.s}"` : ""}`, f = x.f !== undefined ? `<f>${xml(x.f)}</f>` : "", v = x.v;
  if (v === null || v === undefined) return f ? `${at}>${f}</c>` : x.s ? `${at}/>` : "";
  if (typeof v === "string") return f ? `${at} t="str">${f}<v>${xml(v)}</v></c>` : `${at} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  if (v instanceof CellError) return `${at} t="e">${f}<v>${v.code}</v></c>`;
  return typeof v === "boolean" ? `${at} t="b">${f}<v>${Number(v)}</v></c>` : `${at}>${f}<v>${v}</v></c>`;
}
