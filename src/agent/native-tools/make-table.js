// A list turned into a table by rules: a text file, a CSV or an Excel file goes in, a real Excel file (or CSV) comes out, with doubles gone, sorted and
// summed. Claude only says how; the lines themselves are worked on here. Written out by Claude, 60 receipts took 14 s, every line could go wrong, and there
// was no way to an Excel file but through Excel itself (28 Dec 2026).
import { pivot } from "./pivot-table.js";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname } from "node:path";
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { notThere } from "../../rules/near-names.js";
import { zip } from "../../slides/zip.js";
import { runChangeTable, withResults } from "./change-table.js";
import { textOf } from "./files-more.js";
import { mergeLists } from "./merge-table.js";
import { officeRows, officeSheets } from "./office-text.js";
import { resolveHomePath } from "./sh.js";

export const TABLE_HELP = `Makes an Excel file (or .csv) in one call, without Excel. Three ways: files: several lists become one (below); from: a list file (.txt, .csv, .xlsx) whose lines are turned into rows by your rules, never typed out by you; or rows: your own rows, headings first ("=B2*C2" is a formula; sum and sort work here too). Several sheets in one file: sheets: [{name: "5A", rows: [...]}, …] in ONE call instead of rows, never one file for each.
With from, each line is split where it has tabs, ; | , or two spaces (split: another separator). columns, in the order you want: {name, from: 1 (which part of the line, or its heading), take: "^\\\\d+" (only what this pattern finds; its first group if it has one), as: "text" | "name" (Capital Letters) | "date" | "number" | "money", map: {"food": ["Rewe", "Aldi"]} (what the part becomes; anything else is told to you), times: "Price" (multiplied by that part)}. only / without: {"Returned": "yes"} takes only, or leaves out, the lines where that part says so ("<50" is a limit) (do it only when the user asked).
pivot: {rows: ["Region", "Product"], across: "Month", of: "Turnover"} writes the list summed up instead of the list itself ("for every month by region"; Month: take: "^\\\\d{4}-\\\\d{2}"; without of: lines counted) and tells the sums and the largest falls and rises: never build that with formulas.
unique: true (no line twice; capitals and spaces do not count) or a list of column names; sort: ["Town", "-Amount"]; sum: {of: "Amount", by: "Category"} writes sums with formulas below. To change it, call it again with the same to.
files: [{from: "~/a.csv", columns: {"Name": "Full name", "Who": ["First name", "Surname"]} (only where headings differ; several are joined)}, …], key: ["Mail"] (what says that two lines belong together), right: 2 (that file counts when they disagree, else the first), sort. It answers with every contradiction, every line one file lacks and every likely slip, and writes them into the last column too: tell the user, never settle them yourself.
An Excel file that is there already: to: the file, change: {"B7": 840, "Costs!D2:D9": "=B2*C2"} (null empties a cell), add: [["Tea", 3]] (rows at the end of the list, above its sum), sheet. Everything else in it stays, the sums are worked out at once and told, also what stood there before. Read the file first to know its cells; never open Excel for it. from: another file is changed into to and stays as it is. It answers with the sums and with every line it did not understand.`;
const any = { type: "object", additionalProperties: true };
export const TABLE_PROPERTIES = {
  to: { type: "string", description: "the new file: ~/…/Name.xlsx or .csv" }, from: { type: "string" }, split: { type: "string" }, heading: { type: "boolean", description: "the first line of from is headings (found by itself for .csv and .xlsx)" },
  columns: { type: "array", items: any }, rows: { type: "array", items: { type: "array", items: {} } }, sheets: { type: "array", items: any }, unique: {}, sort: { type: "array", items: { type: "string" } }, sum: any, pivot: any, only: any, without: any, files: { type: "array", items: any }, key: { type: "array", items: { type: "string" } }, right: { type: "number" },
  change: { ...any, description: "cells of the Excel file: {\"B7\": 840}" }, add: { type: "array", items: { type: "array", items: {} } }, sheet: { type: "string" },
};

const LINES = 20_000, tidy = (s) => String(s ?? "").replace(/[\u200b\ufeff]/g, "").replace(/\s+/g, " ").trim(), low = (s) => tidy(s).toLowerCase();
const SEPARATORS = ["\t", ";", "|", /\s{2,}/, ","];

function cutBy(line, by) {
  if (by !== "," && by !== ";") return line.split(by).map(tidy);
  const out = []; let now = "", quoted = false;
  for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (quoted && line[i + 1] === '"') { now += c; i++; } else quoted = !quoted; } else if (c === by && !quoted) { out.push(tidy(now)); now = ""; } else now += c; }
  return [...out, tidy(now)];
}
/** The separator that cuts most lines into the same number of parts, two at least. */
function separator(lines) {
  let best = null;
  for (const by of SEPARATORS) {
    const counts = new Map(); for (const l of lines.slice(0, 200)) { const n = cutBy(l.trim(), by).length; if (n > 1) counts.set(n, (counts.get(n) ?? 0) + 1); }
    const most = Math.max(0, ...counts.values()); if (most > (best?.most ?? 0) * 1.1) best = { by, most };
  }
  return best?.by ?? null;
}

/** "1.234,50 €", "1,234.50", "12,5": a number, or null. */
export function amount(s) {
  const m = /[-−]?\s?\d[\d.,'\s\u00a0\u202f]*/.exec(String(s)); if (!m) return null;
  let t = m[0].replace(/[\s\u00a0\u202f']/g, "").replace("−", "-").replace(/[.,]+$/, ""); const dot = t.lastIndexOf("."), comma = t.lastIndexOf(","), last = Math.max(dot, comma);
  if (dot >= 0 && comma >= 0) t = t.replace(dot > comma ? /,/g : /\./g, "").replace(",", ".");
  else if (last >= 0) { const c = t[last], many = t.split(c).length > 2, thousands = many || t.length - last - 1 === 3 && /^-?[1-9]/.test(t); t = thousands ? t.replaceAll(c, "") : t.replace(c, "."); }
  const n = Number(t); return Number.isFinite(n) ? n : null;
}
const MONTHS = ["jan", "feb", "mar|mär", "apr", "may|mai", "jun", "jul", "aug", "sep", "oct|okt", "nov", "dec|dez"].map((m) => new RegExp(`^(?:${m})`, "i"));
/** A day as "2026-05-03", or null. monthFirst: the column is written the American way. */
export function dayOf(s, monthFirst = false) {
  const t = tidy(s), iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t), num = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/.exec(t), word = /\b(\d{1,2})(?:st|nd|rd|th)?\.?\s+(\p{L}{3,})\.?,?\s+(\d{4})\b/u.exec(t), back = /\b(\p{L}{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/u.exec(t);
  const month = (w) => MONTHS.findIndex((re) => re.test(w)) + 1;
  const [y, m, d] = iso ? iso.slice(1).map(Number) : num ? [Number(num[3]) + (num[3].length === 2 ? 2000 : 0), ...(monthFirst ? [Number(num[1]), Number(num[2])] : [Number(num[2]), Number(num[1])])] : word ? [Number(word[3]), month(word[2]), Number(word[1])] : back ? [Number(back[3]), month(back[1]), Number(back[2])] : [];
  const at = new Date(Date.UTC(y, m - 1, d)); return y && m >= 1 && m <= 12 && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
}
const PART = /^(?:von|van|de|der|den|und|and|of|the|am|an|im|la|le|du|da|di)$/i;
const named = (s) => tidy(s).toLowerCase().split(" ").map((w, i) => (i && PART.test(w) ? w : w.replace(/(^|[-'’])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()))).join(" ");

const EXACT = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i; // a number out of an Excel file: 1.799 there is one point seven, never 1,799
/** One column's words for one line, or { bad } with why. */
function valueOf(c, parts, headings) {
  const at = typeof c.from === "string" && !/^\d+$/.test(c.from) ? headings.findIndex((h) => low(h) === low(c.from)) : Number(c.from) - 1; if (!(at >= 0)) return { bad: `there is no part “${c.from}”` };
  let s = parts[at] ?? "";
  if (c.take) { const m = c.take.exec(s); if (!m) return { bad: `“${s}” has no ${c.name}` }; s = tidy(m[1] ?? m[0]); }
  if (c.map) { const to = Object.entries(c.map).find(([, list]) => [list].flat().some((x) => low(x) === low(s))) ?? Object.entries(c.map).find(([, list]) => [list].flat().some((x) => ` ${low(s)} `.includes(` ${low(x)} `))); return to ? { v: to[0] } : { v: s, odd: `“${s}” is in no group of ${c.name}` }; }
  if (c.as === "name") return { v: named(s) };
  if (c.as === "date") { const v = dayOf(s, c.monthFirst); return v ? { v } : { bad: `“${s}” is no date` }; }
  if (c.as === "number" || c.as === "money") { const v = c.exact && EXACT.test(s) ? Number(s) : amount(s); return v === null ? { bad: `“${s}” is no number` } : { v }; }
  return { v: tidy(s) };
}

const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const letter = (n) => (n >= 26 ? letter(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + (n % 26));
const STYLE = { plain: 0, head: 1, date: 2, money: 3, bold: 4, boldMoney: 5 };
const SHEETS = 60, NO_NAME = /[[\]:*?/\\]/g;
/** The part of one sheet. A cell is a word, a number or {f: formula, v: its result, style}. */
function sheetXml({ rows, kinds = [] }) {
  const cell = (c, r, k) => {
    const at = `${letter(k)}${r + 1}`, kind = r ? kinds[k] : null, style = (c && typeof c === "object" ? c.style : null) ?? (r ? (kind === "date" || kind === "money" ? STYLE[kind] : 0) : STYLE.head), s = style ? ` s="${style}"` : ""; let v = c && typeof c === "object" ? c.v : c;
    if (c?.f) return `<c r="${at}"${s}><f>${xml(c.f)}</f>${v === undefined ? "" : `<v>${v}</v>`}</c>`;
    if (v === "" || v === null || v === undefined) return "";
    if (r && typeof v === "string" && /^=\S/.test(v)) return `<c r="${at}"${s}><f>${xml(v.slice(1))}</f></c>`;
    if (kind === "date" && /^\d{4}-\d\d-\d\d$/.test(v)) v = Date.parse(v) / 864e5 + 25569;
    return typeof v === "number" ? `<c r="${at}"${s}><v>${v}</v></c>` : `<c r="${at}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const wide = Math.max(1, ...rows.map((r) => r.length)), width = (k) => Math.min(60, Math.max(8, ...rows.map((r) => String(typeof r[k] === "object" ? r[k]?.v ?? "" : r[k] ?? "").length)) + 3);
  return `${top}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${Array.from({ length: wide }, (_, k) => `<col min="${k + 1}" max="${k + 1}" width="${width(k)}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((c, k) => cell(c, i, k)).join("")}</row>`).join("")}</sheetData></worksheet>`;
}
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', top = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** An Excel file with these sheets, in their order: [{ name, rows, kinds }]. Until 28 Dec 2026 there was only ever one, and a timetable for four classes was put
 * together by hand out of four unpacked files: 120 s, and nothing could open it. */
function bookFile(list) {
  const OFF = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const rel = (list) => `${top}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([t, to], i) => `<Relationship Id="rId${i + 1}" Type="${OFF}/${t}" Target="${to}"/>`).join("")}</Relationships>`, xf = (n, font, fill = 0) => `<xf numFmtId="${n}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>`;
  return zip([
    ["[Content_Types].xml", `${top}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`],
    ["_rels/.rels", rel([["officeDocument", "xl/workbook.xml"]])], ["xl/_rels/workbook.xml.rels", rel([...list.map((_, i) => ["worksheet", `worksheets/sheet${i + 1}.xml`]), ["styles", "styles.xml"]])],
    ["xl/workbook.xml", `${top}<workbook ${NS} xmlns:r="${OFF}"><sheets>${list.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`],
    ["xl/styles.xml", `${top}<styleSheet ${NS}><fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF7"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">${xf(0, 0)}${xf(0, 1, 2)}${xf(14, 0)}${xf(4, 0)}${xf(0, 1)}${xf(4, 1)}</cellXfs></styleSheet>`],
    ...list.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ]);
}

function inOrder(rows, sort, at) {
  const order = (sort ?? []).map((s) => ({ k: at(String(s).replace(/^-/, "")), back: /^-/.test(s) ? -1 : 1 }));
  return order.length ? [...rows].sort((a, b) => { for (const { k, back } of order) { const d = typeof a[k] === "number" && typeof b[k] === "number" ? a[k] - b[k] : String(a[k]).localeCompare(String(b[k]), undefined, { numeric: true }); if (d) return d * back; } return 0; }) : rows;
}
const round = (n) => Math.round(n * 1e6) / 1e6, shown = (n) => n.toFixed(2);
/** The lines of a list file, each cut into its parts. */
function linesOf(from, split) {
  const office = /^\.xls[xm]$/i.test(extname(from)), raw = office ? officeRows(from) : textOf(from).split(/\r\n|\n|\r/).filter((l) => l.trim());
  if (raw.length > LINES) throw new Error(`at most ${LINES} lines`);
  const by = office ? null : split === "\\t" ? "\t" : split || separator(raw);
  return { office, raw, lines: office ? raw.map((r) => r.map(tidy)) : raw.map((l) => (by ? cutBy(l.trim(), by) : [tidy(l)])) };
}
const monthFirst = (all) => { const days = all.map((s) => /\b(\d{1,2})[/](\d{1,2})[/]\d{2,4}/.exec(s)).filter(Boolean); return days.some((m) => +m[2] > 12) && !days.some((m) => +m[1] > 12); };

const AMOUNT = /^[-+−]?\s?(?:[€$£]\s?)?\d[\d.,' \u00a0]*(?:€|EUR|USD|GBP|[$£])?$/i;
/** Several lists made one: { table, kinds, said }. A column is taken for days or numbers only when every entry of it in every file is one. */
function merged({ files, key, right, sort, split, as = {} }, home) {
  const lists = files.map((f) => {
    const from = resolveHomePath(f.from ?? f, { home, searchDesktop: true }); if (!existsSync(from) || statSync(from).isDirectory()) throw new Error(notThere("file", from, { home }).replace(/^error: /, ""));
    const { office, lines } = linesOf(from, f.split ?? split); return { name: basename(from), columns: f.columns, headings: lines[0] ?? [], lines: lines.slice(1), office, seen: new Map() };
  });
  const said = new Map(), collect = (n, words, f) => { const c = said.get(n) ?? said.set(n, []).get(n); c.push(words); const own = f.seen.get(n) ?? f.seen.set(n, []).get(n); own.push(words); return { v: words }; };
  mergeLists(lists, { key, typed: collect }); // once to see what stands in each column
  const kinds = new Map([...said].map(([n, l]) => [n, Object.entries(as).find(([k]) => low(k) === low(n))?.[1] ?? (l.every((s) => /\d/.test(s) && s.length < 24 && dayOf(s)) ? "date" : l.every((s) => AMOUNT.test(s) && !/^0\d/.test(s) && (s.replace(/\D/g, "").length < 16 || /^-?\d{1,12}\.\d+$/.test(s))) ? "number" : null)]));
  const typed = (n, s, f) => { const kind = kinds.get(n); if (kind === "date") { const v = dayOf(s, monthFirst(f.seen.get(n))); return v ? { v } : { bad: `“${s}” is no date` }; } if (kind === "number" || kind === "money") { const v = f.office && EXACT.test(s) ? Number(s) : amount(s); return v === null ? { bad: `“${s}” is no number` } : { v }; } return { v: s }; };
  const m = mergeLists(lists, { key, right, typed }), at = (n) => { const k = m.names.findIndex((x) => low(x) === low(n)); if (k < 0) throw new Error(`there is no column “${n}”`); return k; };
  return { table: [m.names, ...inOrder(m.rows, sort, at)], kinds: m.names.map((n) => kinds.get(n)), said: m.said };
}

const placeOf = (headings) => (n) => { const k = /^\d+$/.test(n) ? Number(n) - 1 : headings.findIndex((h) => low(h) === low(n)); if (k < 0) throw new Error(`there is no part “${n}”${headings.length ? `, only ${headings.join(", ")}` : ""}`); return k; };
const COMPARED = /^(<=|>=|<|>)\s*(-?[\d.,]+)$/;
/** Which lines count. only {"Town": "Ulm"} keeps those, without {"Amount": "<50"} leaves those out: a word, several, or a limit for numbers. */
function choice({ only, without }, place) {
  const fits = (cell, rule) => { const m = COMPARED.exec(String(rule).trim()); if (!m) return low(cell) === low(rule); const a = amount(cell ?? ""), b = amount(m[2]); if (a === null) return false; return { "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b }[m[1]]; };
  const rules = [[only, true], [without, false]].flatMap(([o, want]) => Object.entries(o ?? {}).map(([n, l]) => ({ k: place(n), l: [l].flat(), want })));
  return (parts) => rules.every(({ k, l, want }) => l.some((r) => fits(parts[k], r)) === want);
}
/** The lines of a list file with headings, chosen: for one letter to each of them (pdf-pages.js). */
export function rowsOf(from, { only, without, split } = {}) {
  const { lines } = linesOf(from, split), [heads = [], ...rows] = lines, keep = choice({ only, without }, placeOf(heads)), kept = rows.filter(keep);
  return { heads, rows: kept, left: rows.length - kept.length };
}
/** A number of one part times the number of another: pieces and price. */
function multiplied(got, k, parts, exact) {
  if (k === null || got.bad) return got;
  const by = exact && EXACT.test(parts[k] ?? "") ? Number(parts[k]) : amount(parts[k] ?? ""), v = typeof got.v === "number" ? got.v : amount(got.v);
  return by === null || v === null ? { bad: `“${parts[k]}” or “${got.v}” is no number` } : { v: round(v * by) };
}
/** Rows by the rules: { rows, odd, twice }. */
function byRules(from, { split, heading, columns, unique, sort, only, without }) {
  const { office, raw, lines } = linesOf(from, split);
  const names = columns.map((c) => c.from).filter((f) => typeof f === "string" && !/^\d+$/.test(f)), first = heading ?? (office || /\.[ct]sv$/i.test(from) || names.length > 0);
  const headings = first ? lines.shift() ?? [] : [], odd = [], rows = [], where = first ? raw.slice(1) : raw;
  for (const c of columns) { c.exact = office; if (c.as === "date") c.monthFirst = monthFirst(lines.map((p) => p.join(" "))); }
  const place = placeOf(headings), rules = choice({ only, without }, place), times = columns.map((c) => (c.times === undefined ? null : place(String(c.times)))); let left = 0;
  lines.forEach((p, i) => {
    if (!rules(p)) { left++; return; }
    const got = columns.map((c, n) => multiplied(valueOf(c, p, headings), times[n], p, office)), bad = got.find((g) => g.bad);
    if (bad) return odd.push(`left out, line ${i + 1 + (first ? 1 : 0)} “${tidy([where[i]].flat().join(" ")).slice(0, 80)}”: ${bad.bad}`);
    for (const g of got) if (g.odd && !odd.includes(g.odd)) odd.push(g.odd);
    rows.push(got.map((g) => g.v));
  });
  const at = (n) => { const k = columns.findIndex((c) => low(c.name) === low(n)); if (k < 0) throw new Error(`there is no column “${n}”`); return k; };
  const keys = unique === true ? columns.map((_, k) => k) : Array.isArray(unique) ? unique.map(at) : null, seen = new Set(), twice = [];
  const kept = !keys ? rows : rows.filter((r) => { const key = keys.map((k) => low(r[k])).join("\u0001"); if (seen.has(key)) { twice.push(r.join(", ")); return false; } seen.add(key); return true; });
  return { rows: inOrder(kept, sort, at), odd, twice, at, left, lines: lines.length };
}

const isFormula = (v) => typeof v === "string" && v.startsWith("=");
const finder = (heads) => (n) => { const k = heads.findIndex((h) => low(h) === low(n)); if (k < 0) throw new Error(`there is no column “${n}”, only ${heads.join(", ")}`); return k; };
/** Rows that came ready, as { table, kinds, said }. */
function ready(rows, args) {
  if (!Array.isArray(rows) || rows.length < 2 || !rows.every(Array.isArray)) throw new Error("from (a list file) or rows (headings first) is needed");
  const kinds = rows[0].map((_, k) => (rows.slice(1).every((r) => !r[k] || /^\d{4}-\d\d-\d\d$/.test(r[k])) && rows.slice(1).some((r) => r[k]) ? "date" : null)), done = finished(rows, args);
  return { table: done.table, kinds, said: `${rows.length - 1} rows${done.said}` };
}
/** The sheets of a file with several, each { name, table, kinds, said }. */
function severalSheets(list) {
  if (!Array.isArray(list) || !list.length || list.length > SHEETS) throw new Error(`sheets is a list of {name, rows}, ${SHEETS} at most`);
  const seen = new Set();
  return list.map((s, i) => {
    const name = tidy(s?.name || `Sheet ${i + 1}`).replace(NO_NAME, "-").replace(/^'+|'+$/g, "").slice(0, 31) || `Sheet ${i + 1}`;
    if (seen.has(low(name))) throw new Error(`two sheets are called “${name}”`); seen.add(low(name));
    try { return { name, ...ready(s?.rows, s ?? {}) }; } catch (e) { throw new Error(`sheet “${name}”: ${e.message}`); }
  });
}
/** Sum and order for rows that came ready: what was asked for is done or refused, never left out without a word (28 Dec 2026: "with the sum below" was told and not there). */
function finished(table, { sum, sort, unique }) {
  const [heads, ...body] = table, at = finder(heads);
  if (unique) throw new Error("unique is for lists in a file (from): leave the doubles out of rows");
  if (sort && body.some((r) => r.some(isFormula))) throw new Error("rows with formulas have to come in their order: leave sort out");
  const rows = sort ? inOrder(body, sort, at) : body;
  const full = rows.map((r) => heads.map((_, k) => (sum && k === at(sum.of) && typeof r[k] === "string" && /^-?\d+(?:\.\d+)?$/.test(r[k].trim()) ? Number(r[k]) : r[k] ?? "")));
  const s = sum ? sums(full, sum, heads, at) : null;
  return { table: [heads, ...full, ...(s?.lines ?? [])], said: s ? `. Sums (${sum.of}): ${s.said}` : "" };
}

/** The sums under the table, as formulas with their results: a line for each group and one for all. */
function sums(rows, sum, columns, at) {
  const of = at(sum.of), by = sum.by ? at(sum.by) : null, L = letter(of), last = rows.length + 1, line = (label, k, f, v) => { const r = columns.map(() => ""); r[k] = { v: label, style: STYLE.bold }; r[of] = { f, v: round(v), style: STYLE.boldMoney }; return r; };
  const own = rows.some((r) => isFormula(r[of])); // worked out when the file is written
  if (rows.some((r) => typeof r[of] !== "number" && r[of] !== "" && !isFormula(r[of]))) throw new Error(`“${sum.of}” has to be a number (as: "money")`);
  const groups = by === null ? [] : [...new Set(rows.map((r) => r[by]))].sort((a, b) => String(a).localeCompare(String(b))).map((g) => [g, rows.filter((r) => r[by] === g).reduce((n, r) => n + (Number(r[of]) || 0), 0)]), total = rows.reduce((n, r) => n + (Number(r[of]) || 0), 0);
  const out = groups.map(([g, v], i) => line(g, by, `SUMIF(${letter(by)}$2:${letter(by)}$${last},${letter(by)}${last + 2 + i},${L}$2:${L}$${last})`, v)), label = by ?? (of ? of - 1 : 1);
  return { lines: [columns.map(() => ""), ...out, line("Total", label, `SUM(${L}2:${L}${last})`, total)], said: own ? "as formulas, below the table" : [...groups.map(([g, v]) => `${g} ${shown(v)}`), `all ${shown(total)}`].join(", ") };
}

/** The columns of nothing but numbers, some of them 10 or more with a long tail of decimals. */
const unround = ([heads = [], ...body], kinds) => heads.map((_, k) => k).filter((k) => { const all = body.map((r) => r[k]).filter((v) => v !== "" && v !== undefined); return !kinds[k] && all.length && all.every((v) => /^-?\d+(?:\.\d+)?(?:e-?\d+)?$/i.test(v)) && all.some((v) => /\.\d{3,}/.test(v) && Math.abs(v) >= 10); });

export function runMakeTable(args = {}, { home = homedir() } = {}) {
  try {
    if (!args.to || !/\.(?:xlsx|csv)$/i.test(args.to)) return { text: "error: to is the new file, ending in .xlsx or .csv" };
    if (args.change || args.add) return runChangeTable(args, { home });
    const to = resolveHomePath(args.to, { home });
    if (existsSync(to) && !isOwnFile(to)) return { text: `error: ${args.to} is there already and is the user's: take another name` };
    let table, kinds = [], said, book = null;
    if (args.sheets) {
      if (args.from || args.files || args.rows) return { text: "error: sheets holds the rows of each sheet itself: leave rows, from and files out" };
      if (!/\.xlsx$/i.test(to)) return { text: "error: only an .xlsx has several sheets" };
      book = severalSheets(args.sheets); said = `${book.length} sheets: ${book.map((s) => `“${s.name}” ${s.said}`).join("; ")}`;
    } else if (args.files) {
      if (!Array.isArray(args.files)) return { text: "error: files is a list of {from, columns}" };
      ({ table, kinds, said } = merged(args, home));
      if (args.sum) { const done = finished(table, { sum: args.sum }); table = done.table; said += done.said; }
    } else if (args.from) {
      const from = resolveHomePath(args.from, { home, searchDesktop: true });
      if (!existsSync(from) || statSync(from).isDirectory()) return { text: notThere("file", from, { home }) };
      if (!Array.isArray(args.columns) || !args.columns.length || args.columns.some((c) => !c?.name || c.from === undefined)) return { text: "error: columns is a list of {name, from, …}" };
      const columns = args.columns.map((c) => ({ ...c, take: c.take ? new RegExp(c.take, "iu") : null })), r = byRules(from, { ...args, columns });
      if (!r.rows.length) return { text: `error: no line fitted the rules: ${r.odd.slice(0, 3).join("; ")}` };
      const s = args.sum && !args.pivot ? sums(r.rows, args.sum, columns, r.at) : null, up = args.pivot ? pivot(r.rows, args.pivot, r.at, STYLE) : null;
      kinds = up?.kinds ?? columns.map((c) => c.as); table = up?.table ?? [columns.map((c) => c.name), ...r.rows, ...(s?.lines ?? [])];
      said = [`${r.rows.length} rows from ${r.lines} lines${up ? " summed up" : ""}`, (args.only || args.without) && `${r.left} lines left out by ${args.only ? "only" : "without"}`, up?.said, s && `Sums (${args.sum.of}): ${s.said}`, r.twice.length && `${r.twice.length} doubles left out: ${r.twice.slice(0, 5).join(" / ")}${r.twice.length > 5 ? " / …" : ""}`,
        r.odd.length ? `Not as expected (tell the user or change the rules): ${r.odd.slice(0, 12).join("; ")}${r.odd.length > 12 ? `; and ${r.odd.length - 12} more` : ""}` : "every line was understood",
        !up && `it begins: ${[columns.map((c) => c.name), ...r.rows.slice(0, 3)].map((x) => x.join(" | ")).join(" // ")}`].filter(Boolean).join(". ");
    } else {
      if (args.pivot) return { text: "error: pivot needs from, the file with the list" };
      ({ table, kinds, said } = ready(args.rows, args));
    }
    mkdirSync(dirname(to), { recursive: true });
    const flat = (c) => String((c && typeof c === "object" ? c.v : c) ?? ""), quoted = (s) => (/[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
    book ??= [{ name: "Table", table, kinds }]; const excel = /\.xlsx$/i.test(to);
    const save = () => { writeFileSync(to, excel ? withResults(bookFile(book.map((s) => ({ name: s.name, rows: s.table, kinds: s.kinds })))) : `\ufeff${table.map((r) => r.map((c) => quoted(flat(c))).join(",")).join("\n")}\n`); rememberWritten(to); };
    const back = () => new Map(officeSheets(to).map((s) => [s.name, s.grid]));
    save();
    // Results such as 862.9719376 are shown with two decimals; the cell keeps the whole number.
    if (excel && (args.rows || args.sheets)) {
      const got = back(), long = book.map((s) => unround(got.get(s.name) ?? [], s.kinds));
      if (long.some((l) => l.length)) { book = book.map((s, i) => ({ ...s, kinds: s.table[0].map((_, k) => (long[i].includes(k) ? "money" : s.kinds[k])) })); save(); }
    }
    const there = excel ? back() : null;
    if (there && book.some((s) => (there.get(s.name) ?? []).length < s.table.filter((r) => r.some((c) => flat(c))).length)) return { text: `error: ${args.to} was written, but reading it back shows fewer rows` };
    return { text: `ok: made ${to.replace(home, "~")}: ${said}. The file is saved and was read back; it is not open` };
  } catch (e) { return { text: `error: ${e.message}` }; }
}
