// New rows at the end of a list in an Excel file, also when its sum stands below: the sum moves down, and whatever reached to the last row of the list (sums
// on any sheet, charts, colour rules, choice lists, tables) reaches to the new last row.
import { basename, dirname, join } from "node:path";
import { looksAt, parse } from "./formula.js";
import { attr, plain, tags } from "./office-text.js";

const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const REF = /"(?:[^"]|"")*"|((?:'(?:[^']|'')+'|[\p{L}_][\p{L}\d_.]*)!)?(?<![\p{L}\d_.$:])(\$?[a-z]{1,3}\$?|(?=\$?\d+:))(\$?)(\d+)(?::(\$?[a-z]{1,3}\$?|(?=\$?\d))(\$?)(\d+))?(?![\p{L}\d_.(!:])/giu;

/** A formula after `n` rows were pushed in at row `at` of the sheet `name`. `home`: the sheet the formula stands on; `row`: its row there. */
export function pushed(f, { name, home, at, n, row = 0, grow = true }) {
  return f.replace(REF, (all, sheet, c1, fix1, r1, c2, fix2, r2) => {
    if (r1 === undefined) return all;
    const on = sheet ? sheet.slice(0, -1).replace(/^'|'$/g, "").replaceAll("''", "'") : home; if (on?.toLowerCase() !== name.toLowerCase()) return all;
    const a = Number(r1), from = a >= at ? a + n : a, start = `${sheet ?? ""}${c1}${fix1}${from}`; if (r2 === undefined) return start;
    const b = Number(r2), fixed = fix2 === "$" || c2.endsWith("$") && c2.length > 1, own = home?.toLowerCase() === name.toLowerCase() && !fixed && b === row; // "all up to this row" stays so
    return `${start}:${c2}${fix2}${b >= at || (grow && b === at - 1 && !own) ? b + n : b}`;
  });
}

const filled = (row) => [...row.cells.values()].filter((x) => x.v !== null || x.f);
/** Whether a row sums up what stands above it: a formula over cells above, in its own column. */
const isSum = (row, r, book) => filled(row).some((x) => {
  if (!x.f) return false; let areas; try { areas = looksAt(parse(x.f, book.names)); } catch { return /\bSUBTOTAL\(|\bSUM\(/i.test(x.f); }
  return areas.some((t) => !t.one && !t.sheet && t.area.c1 <= x.c && t.area.c2 >= x.c && t.area.r2 < r);
});

/** Where the list ends: its last row, or why that cannot be told. */
export function endOfList(book, sheet) {
  const rows = [...sheet.rows].filter(([, row]) => filled(row).length).sort((a, b) => a[0] - b[0]); if (!rows.length) throw new Error(`the sheet “${sheet.name}” is empty: use change`);
  const first = rows.findIndex(([r, row], i) => i > 0 && isSum(row, r, book)); if (first < 0) return rows.at(-1)[0];
  if (rows.slice(first).some(([, row]) => filled(row).length > 1 && !filled(row).some((x) => x.f))) throw new Error(`below the sum in row ${rows[first][0]} of “${sheet.name}” stands more: say with change which cells are meant`);
  return rows[first - 1][0];
}

const REFS = /(<(?:\w+:)?(mergeCell|conditionalFormatting|dataValidation|hyperlink|autoFilter|ignoredError|table)\b[^>]*?\s(?:sq)?ref=")([^"]+)(")/g;
const files = (book, path) => { const rels = book.part(`${dirname(path)}/_rels/${basename(path)}.rels`); return tags(rels, "Relationship").map((r) => { const to = attr(r.tag, "Target") ?? ""; return { type: (attr(r.tag, "Type") ?? "").split("/").at(-1), path: to.startsWith("/") ? to.slice(1) : join(dirname(path), to) }; }); };

/** Pushes `n` empty rows in at row `at`. */
export function pushRows(book, sheet, at, n) {
  const how = { name: sheet.name, at, n }, areas = (s, grow) => s.split(" ").map((r) => pushed(r, { ...how, home: sheet.name, grow })).join(" ");
  const refs = (text) => text.replace(REFS, (_, a, kind, r, z) => a + areas(r, kind !== "mergeCell" && kind !== "hyperlink") + z), inside = (text, re, home, grow) => text.replace(re, (_, a, f, z) => a + xml(pushed(plain(f), { ...how, home, grow })) + z);
  const beside = files(book, sheet.path), deep = (s) => Number(/\d+/.exec(s)[0]);
  for (const f of beside.filter((b) => /comments?$/i.test(b.type))) if ([...book.part(f.path).matchAll(/\sref="([A-Z]+\d+)"/g)].some((m) => deep(m[1]) >= at)) throw new Error("a comment stands below the list and would lose its cell: change it in Excel");
  // The cells themselves: what stands below goes down, and every formula in the file follows.
  for (const s of book.sheets) for (const [r, row] of s.rows) for (const x of row.cells.values()) if (x.f !== undefined) {
    const f = pushed(x.f, { ...how, home: s.name, row: r }); if (f !== x.f) Object.assign(x, { f, dirty: true, fresh: true });
  }
  const rows = new Map(); for (const [r, row] of [...sheet.rows].sort((a, b) => a[0] - b[0])) {
    if (r < at) { rows.set(r, row); continue; }
    for (const x of row.cells.values()) Object.assign(x, { r: r + n, dirty: true });
    rows.set(r + n, { ...row, attrs: row.attrs.replace(/(\sr=")\d+/, `$1${r + n}`) });
  }
  sheet.rows = rows; sheet.merged = sheet.merged.map((m) => areas(m, false));
  // Then what reaches over cells: rules, choice lists, tables, charts, names; and what floats below the list.
  const data = /<sheetData[\s\S]*<\/sheetData>|<sheetData\s*\/>/, text = book.part(sheet.path), cells = data.exec(text)?.[0] ?? "", [front, back] = [text.slice(0, text.indexOf(cells)), text.slice(text.indexOf(cells) + cells.length)];
  const rule = /(<(?:xm:)?(?:formula[12]?|f)>)([^<]*)(<)/g;
  book.newParts.set(sheet.path, front + cells + inside(refs(back), rule, sheet.name, true).replace(/(<xm:sqref>)([^<]*)(<)/g, (_, a, r, z) => a + areas(r, true) + z));
  for (const f of beside) {
    if (f.type === "table") book.newParts.set(f.path, refs(book.part(f.path)));
    if (f.type === "drawing") book.newParts.set(f.path, book.part(f.path).replace(/(<(?:\w+:)?row>)(\d+)(?=<)/g, (_, a, r) => a + (Number(r) >= at - 1 ? Number(r) + n : r)));
  }
  for (const path of book.zip.keys()) if (/^xl\/charts\/chart[^/]*\.xml$/.test(path)) { const was = book.part(path), now = inside(was, /(<(?:c:)?f>)([^<]*)(<)/g, null, true); if (now !== was) book.newParts.set(path, now); }
  const names = book.part("xl/workbook.xml"), after = inside(names, /(<definedName\b[^>]*>)([^<]*)(<)/g, null, true); if (after !== names) book.newParts.set("xl/workbook.xml", after);
  book.names = new Map([...book.names].map(([k, f]) => [k, pushed(f, { ...how, home: null })]));
}
