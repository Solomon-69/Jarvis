// Cells of an Excel file that is there already are changed in the file itself, without Excel: "the rent goes up to 840 in July" is one call. Everything else in
// the file stays, the sums that hang on it are worked out at once, and the answer says what stood there before, so that it can be put back.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { notThere } from "../../rules/near-names.js";
import { heardText } from "../../rules/index.js";
import { ExcelBook, same } from "./excel-book.js";
import { CellError, areaOf, letters, parse, shift } from "./formula.js";
import { attr, tags } from "./office-text.js";
import { resolveHomePath } from "./sh.js";

const MOST = 5000, TOLD = 12;
const VERBS = /(?<!\p{L})(?:chang|set|put|add|enter|writ|fill|updat|correct|fix|mak|rais|increas|lower|reduc|replac|remov|delet|clear|insert|append|edit|amend|adjust|mov|swap|turn|renam|goes? (?:up|down)|went (?:up|down)|is (?:now|wrong)|was wrong|should (?:be|say)|instead|not \S+ but|änder|trag|setz|schreib|erhöh|korrigier|füg|ajout|modifi|corrig|met[st]?\b|augment|cambi|añad|agreg|pon)/iu;
const NOT = /\b(?:don['’]?t|do not|never|without)\b[^.!?]{0,30}\b(?:chang|edit|touch|modif|writ|alter)/i;
/** The person asked for something to be changed, in their own words: only then a file of theirs is written to. */
export const changeAsked = (said) => VERBS.test(said) && !NOT.test(said);

const shown = (v) => (v === null || v === undefined ? "empty" : v instanceof CellError ? v.code : typeof v === "number" ? String(Number(v.toPrecision(12))) : typeof v === "boolean" ? String(v).toUpperCase() : `“${v.length > 40 ? `${v.slice(0, 40)}…` : v}”`);
/** Functions younger than the file format carry a mark in the file; without it Excel shows #NAME?. */
const YOUNG = /(?<![\w.])(XLOOKUP|IFS|SWITCH|CONCAT|TEXTJOIN|MAXIFS|MINIFS)(?=\()/gi;
function formula(s) {
  const f = s.slice(1).trim().replace(/"(?:[^"]|"")*"|;/g, (m) => (m === ";" ? "," : m));
  try { parse(f, { get: () => "0" }); } catch { throw new Error(`the formula ${s} is not written as Excel files have it: English names and commas, such as =SUM(B2:B9)`); }
  return f.replace(/"(?:[^"]|"")*"|[^"]+/g, (m) => (m[0] === '"' ? m : m.replace(YOUNG, (n) => `_xlfn.${n.toUpperCase()}`)));
}
const PLAIN = /^-?(?:0|[1-9]\d{0,14})(?:\.\d+)?$/, DAY = /^\d{4}-\d\d-\d\d$/;

/** One value into one cell, in the look the cell has, or that of the cell above it. */
function put(book, sheet, c, r, value, first) {
  const old = book.cell(sheet, c, r), above = r - 1 > first ? book.cell(sheet, c, r - 1) : null, s = old?.s ?? above?.s ?? null;
  if (value && typeof value === "object") throw new Error("a value is a number, words, true, false or null");
  if (value === null || value === undefined || value === "") return book.put(sheet, c, r, { v: null, s });
  if (typeof value === "string" && /^=\S/.test(value)) return book.put(sheet, c, r, { f: value.slice(1), s });
  if (typeof value === "string" && DAY.test(value) && !Number.isNaN(Date.parse(value))) return book.put(sheet, c, r, { v: Date.parse(value) / 864e5 + 25569 - (book.since1904 ? 1462 : 0), s: book.dayStyle(s) });
  return book.put(sheet, c, r, { v: typeof value === "string" && PLAIN.test(value) && typeof old?.v !== "string" ? Number(value) : value, s });
}

function sheetFor(book, name) {
  const sheet = book.sheet(name); if (!sheet) throw new Error(`there is no sheet “${name}”, only ${book.sheets.map((s) => `“${s.name}”`).join(", ")}`);
  if (sheet.locked) throw new Error(`the sheet “${sheet.name}” is protected by its owner`);
  return sheet;
}

/** { "B7": 840, "Costs!C2:C9": "=A2*B2" }: a formula for several cells is meant for the first one and goes on from there. */
function setCells(book, change, at) {
  const list = [];
  for (const [key, given] of Object.entries(change)) {
    const m = /^(?:(.+)!)?(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)$/i.exec(key.trim()); if (!m) throw new Error(`“${key}” is no cell: write B7, B2:B9 or Sheet!B7`);
    const sheet = sheetFor(book, m[1]?.replace(/^'|'$/g, "") ?? at), a = areaOf(m[2]), value = typeof given === "string" && /^=\S/.test(given) ? `=${formula(given)}` : given;
    if ((a.r2 - a.r1 + 1) * (a.c2 - a.c1 + 1) + list.length > MOST) throw new Error(`at most ${MOST} cells in one call`);
    const first = Math.min(...sheet.rows.keys());
    for (let r = a.r1; r <= a.r2; r++) for (let c = a.c1; c <= a.c2; c++) {
      const over = sheet.merged.map(areaOf).find((g) => r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2 && !(r === g.r1 && c === g.c1));
      if (over) throw new Error(`${letters(c)}${r} is part of a joined cell: use ${letters(over.c1)}${over.r1}`);
      put(book, sheet, c, r, typeof value === "string" && value[0] === "=" ? `=${shift(value.slice(1), r - a.r1, c - a.c1)}` : value, first); list.push({ sheet, c, r });
    }
  }
  return list;
}

/** Rows under the last one of the list. A formula in the row above goes on by itself where nothing is given for its column. */
function addRows(book, rows, at) {
  const sheet = sheetFor(book, at), end = book.used(sheet), left = [...sheet.rows.values()].reduce((n, r) => [...r.cells.values()].reduce((k, x) => (x.v !== null || x.f ? Math.min(k, x.c) : k), n), end.c), list = [];
  if (!end.r) throw new Error(`the sheet “${sheet.name}” is empty: use change`);
  if (rows.length * end.c > MOST) throw new Error(`at most ${MOST} cells in one call`);
  const last = [...sheet.rows.get(end.r).cells.values()], sum = last.find((x) => x.f && !book.cell(sheet, x.c, end.r - 1)?.f && /\b(?:SUM|SUBTOTAL|AVERAGE|COUNT|SUMIFS?)\(/i.test(x.f)), first = Math.min(...sheet.rows.keys());
  if (sum) throw new Error(`the last row (${end.r}) is a sum, and rows cannot be pushed in above it yet: make a new file with from, columns and sum`);
  rows.forEach((row, i) => {
    const r = end.r + 1 + i;
    for (let c = left; c <= Math.max(end.c, left + row.length - 1); c++) {
      const given = row[c - left], above = book.cell(sheet, c, r - 1);
      if (given === undefined || given === null) { if (above?.f && end.r > first) book.put(sheet, c, r, { f: shift(above.f, 1, 0), s: above.s }); else continue; }
      else put(book, sheet, c, r, typeof given === "string" && /^=\S/.test(given) ? `=${formula(given)}` : given, first);
      list.push({ sheet, c, r });
    }
  });
  growTables(book, sheet, end.r, end.r + rows.length);
  return list;
}
/** A list that was made a table in Excel ends where its last row is: it grows with the rows. */
function growTables(book, sheet, was, now) {
  const rels = book.part(`${dirname(sheet.path)}/_rels/${basename(sheet.path)}.rels`);
  for (const r of tags(rels, "Relationship").filter((x) => /\/table$/.test(attr(x.tag, "Type") ?? ""))) {
    const to = attr(r.tag, "Target") ?? "", path = to.startsWith("/") ? to.slice(1) : join(dirname(sheet.path), to), text = book.part(path);
    const ref = /<table\b[^>]*?\sref="([A-Z]+\d+:[A-Z]+)(\d+)"/.exec(text); if (!ref || Number(ref[2]) !== was) continue;
    if (Number(/\stotalsRowCount="(\d+)"/.exec(text)?.[1] ?? 0)) throw new Error("the last row of this table is its sum: change it in Excel");
    book.newParts.set(path, text.replaceAll(`ref="${ref[1]}${was}"`, `ref="${ref[1]}${now}"`));
  }
}

/** The new file is opened again and has to say, cell by cell, what it was meant to say. */
function check(book, bytes) {
  const back = new ExcelBook(bytes);
  for (const [i, s] of book.sheets.entries()) for (const row of s.rows.values()) for (const x of row.cells.values()) {
    const y = back.cell(back.sheets[i], x.c, x.r); if (!same(x.v ?? null, y?.v ?? null) || (x.f ?? null) !== (y?.f ?? null)) throw new Error(`nothing was changed: ${letters(x.c)}${x.r} would not have come out right`);
  }
}

const DATE_SAID = (book, x) => (typeof x?.v === "number" && book.dates[Number(x.s ?? 0)] === "d" ? new Date(Math.round((x.v + (book.since1904 ? 1462 : 0) - 25569) * 864e5)).toISOString().slice(0, 10) : null);
function tell(book, list) {
  return `${list.slice(0, TOLD).map(({ sheet, x, was }) => {
    const label = [...sheet.rows.get(x.r).cells.values()].find((y) => y.c < x.c && typeof y.v === "string" && y.v.trim())?.v;
    const before = DATE_SAID(book, { ...x, v: was }) ?? shown(was), now = DATE_SAID(book, x) ?? (x.unknown ? `=${x.f}` : shown(x.v));
    return `${book.sheets.length > 1 ? `${sheet.name}!` : ""}${letters(x.c)}${x.r}${label ? ` (${label.slice(0, 30)})` : ""} ${before} → ${now}`;
  }).join("; ")}${list.length > TOLD ? `; and ${list.length - TOLD} more` : ""}`;
}

/** Every formula of a file that Jarvis has just made gets its result, so that it is there before Excel ever opened the file. */
export function withResults(bytes) { const book = new ExcelBook(bytes); book.workOut(); const out = book.bytes(); check(book, out); return out; }

export function runChangeTable({ to, from = to, change = {}, add = [], sheet } = {}, { home, said = heardText() } = {}) {
  const file = resolveHomePath(from, { home, searchDesktop: true }), out = from === to ? file : resolveHomePath(to, { home });
  if (!existsSync(file) || statSync(file).isDirectory()) return { text: notThere("file", file, { home }) };
  if (![file, out].every((f) => /^\.xls[xm]$/i.test(extname(f))) || extname(file).toLowerCase() !== extname(out).toLowerCase()) return { text: "error: change and add work on Excel files (.xlsx)" };
  if (!Array.isArray(add) || !add.every(Array.isArray) || !change || typeof change !== "object" || Array.isArray(change)) return { text: 'error: change is {"B7": 840}, add is a list of rows' };
  const own = isOwnFile(out);
  if (existsSync(out) && !own && out !== file) return { text: `error: ${to} is there already and is the user's: take another name` };
  if (existsSync(out) && !own && !changeAsked(said)) return { text: `error: ${to} is the user's, and they did not ask for a change in it: give from (this file) and to (a new name)` };
  if (existsSync(join(dirname(out), `~$${basename(out)}`))) return { text: `error: ${to} is open in Excel, which would write over the change: change it there` };
  const before = readFileSync(file), book = new ExcelBook(before), cells = [...addRows0(book, add, sheet), ...setCells(book, change, sheet)];
  if (!cells.length) return { text: "error: nothing to change was given" };
  const direct = new Set(cells.map(({ sheet: s, c, r }) => book.cell(s, c, r))), { moved, unknown } = book.workOut(), bytes = book.bytes();
  check(book, bytes); writeFileSync(out, bytes);
  if (!readFileSync(out).equals(bytes)) { if (out === file) writeFileSync(out, before); return { text: `error: ${to} could not be written` }; }
  if (own || out !== file) rememberWritten(out);
  const later = moved.filter((m) => !direct.has(m.x));
  return { text: [`ok: changed ${out.replace(home, "~")}: ${tell(book, cells.map(({ sheet: s, c, r }) => { const x = book.cell(s, c, r); return { sheet: s, x, was: x.was }; }))}`,
    later.length ? `With it moved: ${tell(book, later)}` : "No other sum hangs on it", unknown.length ? `Only Excel can work out, when it opens the file: ${tell(book, unknown)}` : "", "Everything else in the file is as it was. It is saved and was read back; it is not open"].filter(Boolean).join(". ") };
}
const addRows0 = (book, rows, at) => (rows.length ? addRows(book, rows, at) : []);
