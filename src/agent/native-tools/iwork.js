// macOS iWork (Numbers, Pages) and TextEdit direct tools via Apple Events / UTF-8 file write.
import { seen, stepsOf, writeLive } from "./write-live.js";
import { fromMarks, isMarked, isPage, isRich, textIn, writeText } from "./rich-text.js";
import { openTarget } from "../../platform/newest.js";
import { existsSync, mkdirSync } from "node:fs";
import { heardText, checkOpen, checkReplace, checkWrite, newPageAsked, savedBeside } from "../../rules/index.js";
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { basename, dirname } from "node:path";
import { asq, exec, osascript, resolveHomePath } from "./sh.js";
import { freeBeside, wrote } from "./last-page.js";
import { NO_SCRIPT } from "./may-script.js";
import { chooseTable, madeTable } from "./which-table.js";
import { TABLE_ACTIONS, runTextTable } from "./textedit-table.js";
import { decimalMark, localCell, localRows } from "../../platform/number-format.js";

const NUMBERS = "com.apple.Numbers";
const PAGES = "com.apple.Pages";
const TEXTEDIT = "com.apple.TextEdit";

const NUMBERS_RE = /表格|电子表格|数字表格|\b(numbers|spreadsheet|sheet|table)\b/i;
const PAGES_RE = /\bpages\b|文稿/i;
const TEXTEDIT_RE = /文本编辑|\btext\s*edit\b|\bhtml\b/i;

export const wantsNumbers = (messages) =>
  messages.some((m) => m.role === "user" && typeof m.content === "string" && NUMBERS_RE.test(m.content));
export const wantsPages = (messages) =>
  messages.some((m) => m.role === "user" && typeof m.content === "string" && PAGES_RE.test(m.content));
export const wantsTextEdit = (messages) =>
  messages.some((m) => m.role === "user" && typeof m.content === "string" && TEXTEDIT_RE.test(m.content));

export const NUMBERS_HELP = "Create a new Apple Numbers spreadsheet populated with a 2D table of rows, or read, sort and add to the table of the open Numbers document, directly via Apple Events.";
export const NUMBERS_PROPERTIES = {
  action: { type: "string", enum: ["create_table", "read_table", "edit_table"], description: "edit_table does all of sort_by, add_rows and cells that are given, in this order, and returns the table" },
  title: { type: "string", description: "create_table: its name" },
  document: { type: "string", description: "read_table, edit_table: the name of the open table meant; others may be open" },
  sort_by: { type: "string", description: "edit_table: the heading of the column to sort by" },
  descending: { type: "boolean", description: "Biggest or latest first" },
  add_rows: { type: "array", description: "edit_table: rows to add at the bottom; a value may be a formula: [[\"Total\", \"\", \"=SUM(C2:C5)\"]]", items: { type: "array", items: { type: "string" } } },
  cells: { type: "object", description: "edit_table: cells to set: {\"B7\": \"12\"}" },
  rows: {
    type: "array",
    description: "create_table: rows, e.g. [[\"Region\", \"Q1\"], [\"North\", \"120\"]]",
    items: { type: "array", items: { type: "string" } },
  },
};

export const PAGES_HELP = "Create or write text into an Apple Pages document directly via Apple Events.";
export const PAGES_PROPERTIES = {
  action: { type: "string", enum: ["write_document", "styled"] },
  text: { type: "string" },
  size: { type: "number", description: "styled: points" },
  app: { type: "string" },
  new_document: { type: "boolean", description: "Even if a blank one is open" },
};

export const TEXTEDIT_HELP = "Write plain text or code (such as HTML) in TextEdit and optionally save it to a file inside the user's home folder, without rich-text escaping or Save dialogs.";
export const TEXTEDIT_PROPERTIES = {
  action: { type: "string", enum: ["write_document", ...TABLE_ACTIONS], description: "edit_table does cells, remove_rows, add_rows (above a total), sort_by, style, in this order" },
  text: { type: "string", description: "write_document: plain text; with save_path .rtf also a page with a table: \"# Title\", rows as \"| cell | cell |\" (headings first, no line of dashes), text below it" },
  rows: { type: "array", description: "create_table: rows, the headings first", items: { type: "array", items: { type: "string" } } },
  title: { type: "string", description: "create_table: a heading over it" },
  document: { type: "string", description: "The open page meant, when not the front one" },
  cells: { type: "object", description: "{\"A4\": \"Yusuf\"}" },
  sentences: { type: "object", description: 'Text beside the table to correct: {"old": "new"}' },
  remove_rows: { type: "array", description: "By first cell or number", items: { type: "string" } },
  add_rows: { type: "array", items: { type: "array", items: { type: "string" } } },
  sort_by: { type: "string", description: "A heading" },
  style: { type: "object", description: 'How rows look, by number or by words only that row has: {"4": {"bold": true, "color": "red"}}' },
  descending: { type: "boolean" },
  save_path: { type: "string", description: "Optional path inside the home folder to save the file (e.g. ~/Desktop/osd-compare/fish.html)" },
};

// The front table as lines of tabs. A whole number is written without the ",0" AppleScript gives every number of a table.
const TABLE_TEXT = `set t to table 1 of active sheet of d
      set called to (id of d) & "|" & (name of d)
      set out to {}
      set AppleScript's text item delimiters to tab
      repeat with r in rows of t
        set line_ to {}
        repeat with v in (value of every cell of r) as list
          set v to contents of v
          if v is missing value then set v to ""
          if class of v is real then
            if v = (v div 1) and v < 1.0E+9 then set v to v as integer
          end if
          set end of line_ to v as text
        end repeat
        set end of out to line_ as text
      end repeat
      set AppleScript's text item delimiters to linefeed
      return called & linefeed & (out as text)`;
/** "6D0C…|Rivers\nName\t…" -> the document's number, its name and its table. */
const named = (out) => { const [, id, name, table] = /^(?:([^|\n]*)\|)?([^\n]*)\n?([\s\S]*)$/.exec(out); return { id, name: name.replace(/\.numbers$/i, ""), table }; };

const column = (letters) => [...letters.toUpperCase()].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0); // "D" is 4

/** Sorts by a heading, adds rows (values or formulas) at the bottom and sets cells, in one script, and gives the table as it is then. */
async function editTable({ document, sort_by, descending, add_rows, cells }, run) {
  const steps = [];
  if (sort_by !== undefined) {
    steps.push(`set heads to value of every cell of row 1 of t
      set at_ to 0
      repeat with i from 1 to count of heads
        if (item i of heads as text) is ${asq(sort_by)} then set at_ to i
      end repeat
      if at_ is 0 then return "error: no column called " & ${asq(sort_by)}
      sort t by (column at_ of t) direction ${descending ? "descending" : "ascending"}`);
  }
  for (const row of Array.isArray(add_rows) ? add_rows : []) {
    if (!Array.isArray(row)) return { text: "error: add_rows must be a list of rows" };
    steps.push(`add row below last row of t
      ${row.map((v, i) => (String(v ?? "") === "" ? "" : `set value of cell ${i + 1} of last row of t to ${asq(v)}`)).filter(Boolean).join("\n      ")}`);
  }
  for (const [cell, v] of Object.entries(cells ?? {})) {
    if (!/^[A-Z]{1,3}\d{1,5}$/i.test(cell)) return { text: `error: ${cell} is not a cell` };
    steps.push(`set value of cell ${asq(cell.toUpperCase())} of t to ${asq(v)}`);
  }
  if (!steps.length) return { text: "error: edit_table needs sort_by, add_rows or cells" };
  // A new column or a cell below the last row: the table grows first ("Can't get column 4", 26 Dec 2026).
  const at = Object.keys(cells ?? {}).map((c) => /^([A-Z]+)(\d+)$/i.exec(c)), wide = Math.max(0, ...at.map((m) => column(m[1])), ...(Array.isArray(add_rows) ? add_rows : []).map((r) => r.length)), long = Math.max(0, ...at.map((m) => Number(m[2])));
  if (wide) steps.unshift(`if (column count of t) < ${wide} then set column count of t to ${wide}`);
  if (long) steps.splice(steps.length - at.length, 0, `if (row count of t) < ${long} then set row count of t to ${long}`);
  const out = await osascript(`tell application id ${asq(NUMBERS)}
      ${chooseTable(document)}
      set t to table 1 of active sheet of d
      ${steps.join("\n      ")}
      ${TABLE_TEXT}
    end tell`, 30000, run);
  if (out.startsWith("error:")) return { text: out };
  const { id, name, table } = named(out);
  madeTable(name, id);
  return { text: `ok: the table “${name}” is now:\n${table}` };
}

/** ChatGPT made "an Excel file" in Numbers: 10 s for nothing (28 Dec 2026). Asked before the quick way too (delegate-tools.js). */
export const EXCEL_ASKED = "error: they asked for an Excel file: use make_table with to: \"….xlsx\", then open it with open_app and app Microsoft Excel";
export const excelNotNumbers = (args, said) => String(args?.action ?? "").toLowerCase() === "create_table" && /\bexcel\b|\.xlsx\b/i.test(said) && !/\b(?:apple |in )numbers\b/i.test(said);
export async function runNumbers(args = {}, { run = exec, agent, said = [heardText(), agent?.said ?? ""].flat().join(" ") } = {}) {
  const action = String(args.action ?? "").toLowerCase();
  if (action === "read_table") {
    const out = await osascript(`tell application id ${asq(NUMBERS)}
      ${chooseTable(args.document)}
      ${TABLE_TEXT}
    end tell`, 20000, run);
    if (out.startsWith("error:")) return { text: out };
    const { name, table } = named(out);
    return { text: `ok: the table “${name}”:\n${table}` };
  }
  const dot = await decimalMark();
  if (action === "edit_table") {
    const { add_rows, cells } = args;
    return editTable({ ...args, ...(Array.isArray(add_rows) && { add_rows: localRows(add_rows, dot) }), ...(cells && { cells: Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, localCell(v, dot)])) }) }, run);
  }
  if (action !== "create_table") return { text: "error: action must be create_table, read_table or edit_table" };
  if (excelNotNumbers(args, said)) return { text: EXCEL_ASKED };
  const rows = Array.isArray(args.rows) ? localRows(args.rows, dot) : null;
  if (!Array.isArray(rows) || !rows.length || !rows.every((r) => Array.isArray(r) && r.length > 0)) {
    return { text: "error: rows must be a non-empty 2D array of strings" };
  }
  const numRows = rows.length;
  const numCols = Math.max(...rows.map((r) => r.length));
  const sets = [];
  for (let r = 0; r < numRows; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      sets.push(`set value of cell ${c + 1} of row ${r + 1} of t to ${asq(String(rows[r][c] ?? ""))}`);
    }
  }
  const docName = await osascript(`tell application id ${asq(NUMBERS)}
    set d to make new document
    set t to table 1 of sheet 1 of d
    if (row count of t) < ${numRows} then set row count of t to ${numRows}
    if (column count of t) < ${numCols} then set column count of t to ${numCols}
    ${sets.join("\n    ")}
    return (id of d) & "|" & (name of d)
  end tell`, 30000, run);
  const { id, name } = named(docName);
  madeTable(name, id);
  return { text: `ok: created Numbers document "${name}" with ${numRows}x${numCols} table` };
}

export async function runPages(args = {}, { run = exec } = {}) {
  const action = String(args.action ?? "").toLowerCase();
  if (typeof args.text !== "string" || !args.text.length) return { text: "error: text is required" };
  if (action === "styled" || (action === "write_document" && isMarked(args.text))) return { text: "error: a script cannot give it that look" }; // fast/by-hand.js does
  if (action !== "write_document") return { text: "error: action must be write_document or styled" };
  // Build AppleScript string with explicit `return` for line breaks so paragraphs render cleanly.
  const parts = args.text.replace(/\r\n/g, "\n").split("\n").map(asq).join(" & return & ");
  const forceNew = args.new_document === true;
  const docName = await osascript(`tell application id ${asq(PAGES)}
    set targetDoc to missing value
    ${forceNew ? "" : `if (count of documents) > 0 then
      repeat with d in documents
        try
          if (body text of d) is "" then
            set targetDoc to d
            exit repeat
          end if
        end try
      end repeat
    end if`}
    if targetDoc is missing value then set targetDoc to make new document
    set body text of targetDoc to ${parts}
    return name of targetDoc
  end tell`, 30000, run);
  return { text: `ok: wrote text into Pages document "${docName}"` };
}

const sameText = (a, b) => a !== null && a.replace(/\s+$/, "") === b.replace(/\s+$/, "");
const lines = (text) => text.replace(/\r\n/g, "\n").split("\n").map(asq).join(" & linefeed & ");
/** Puts the words into the window that shows this file, and saves it there: "done", "none" (not open), "typed" (it holds unsaved words), "unknown". */
async function intoWindow(target, text, run, page = false) {
  if (!await run("/usr/bin/pgrep", ["-x", "TextEdit"], { timeout: 3000 }).then(() => true, () => false)) return "none";
  const said = await osascript(`tell application id ${asq(TEXTEDIT)}
    repeat with d in documents
      try
        if (path of d as text) is ${asq(target)} then
          if modified of d then return "typed"
          ${page ? `close d saving no
          return "none"` : `set text of d to ${lines(text)}
          save d
          return "done"`}
        end if
      end try
    end repeat
  end tell
  return "none"`, 8000, run).catch(() => "unknown");
  const s = String(said?.stdout ?? said ?? "").trim();
  return ["done", "none", "typed"].includes(s) ? s : "unknown";
}

/** A plain page shows no marks: "# Tips" and "**now**" stood there as they were typed (28 Dec 2026). */
const bare = (text) => String(text).replace(/^#{1,6}[ \t]+/gm, "").replace(/(\*\*|__)(?=\S)([^\n]*?\S)\1/g, "$2");

/** The lines of a script that put TextEdit's other pages into the Dock and let the page grow to its end. Nothing for a page written whole. */
const grown = (steps) => (steps.length < 2 ? "" : `try
      set n to name of d
      activate
      repeat with v in (get every window whose visible is true)
        if name of v is not n then set miniaturized of v to true
      end repeat
    end try
    ${steps.slice(1).map((s) => `delay 0.25\n    set text of d to ${lines(s)}`).join("\n    ")}`);

/** A name in Documents that nothing has yet: the page's title, or its first words. */
function freePath(args, ending, home) {
  const first = String(args.title ?? args.text ?? args.rows?.[0]?.join(" ") ?? "").split("\n").map((l) => bare(l).trim()).find(Boolean) ?? "";
  const name = first.replace(/[\/:\\\p{Cc}]+/gu, " ").replace(/\s+/g, " ").replace(/^\.+/, "").trim().slice(0, 40).trim() || "Page";
  for (let i = 1; ; i++) {
    const path = resolveHomePath(`~/Documents/${name}${i > 1 ? ` ${i}` : ""}${ending}`, { ...(home && { home }) });
    if (!existsSync(path)) return path;
  }
}

/** A new page needs a script. Where macOS lets none talk to TextEdit, the page is written as a file and opened, which needs no permission; by hand,
 * with TextEdit's own table menu, it took 50 s and left an empty window behind (31 Dec 2026). */
export async function runTextEdit(args = {}, deps = {}) {
  try { return await textEdit(args, deps); } catch (e) {
    const table = String(args.action ?? "").toLowerCase() === "create_table";
    if (e?.code !== NO_SCRIPT || args.save_path || args.document) throw e;
    const r = await textEdit({ ...args, save_path: freePath(args, table ? ".rtf" : ".txt", deps.home) }, deps);
    return !/^ok/.test(r.text) ? r : { ...r, text: `${r.text}\n(A page can only be made as a file here, so it is saved there; say where.)` };
  }
}

async function textEdit(args = {}, { run = exec, home, rt } = {}) {
  const action = String(args.action ?? "").toLowerCase();
  if (TABLE_ACTIONS.includes(action)) return runTextTable({ ...args, action }, { run, rt, home });
  if (action !== "write_document") return { text: "error: action must be write_document" };
  if (typeof args.text !== "string") return { text: "error: text is required" };
  if (args.save_path) {
    let target;
    try { target = resolveHomePath(args.save_path, { ...(home && { home }), searchDesktop: true }); } catch (e) { return { text: `error: ${e.message}` }; }
    const steps = stepsOf(args.text).map((s) => (isRich(target) ? fromMarks(s, { heading: true }) : s)); // before its marks are turned into a page: rows are lines only there
    if (isRich(target)) args = { ...args, text: fromMarks(args.text, { heading: true }) };
    const taken = existsSync(target) && !isOwnFile(target) && newPageAsked() ? target : null; // a second try with another name took 4 s (31 Dec 2026)
    if (taken) target = freeBeside(target);
    const other = taken ? ` (“${basename(taken)}” was there already and stays as it is)` : "";
    checkWrite(target);
    if (args.open_with) checkOpen(String(args.open_with), target);
    mkdirSync(dirname(target), { recursive: true });
    const there = existsSync(target), again = there && isOwnFile(target);
    const rich = isRich(target), page = rich && isPage(args.text), old = there && !again ? await textIn(target, run) ?? "" : "";
    // A written page may hold bold words and pictures that plain words would lose: there no small correction either, only "replace".
    if (there && !again && old !== args.text) checkReplace(target, ...(rich ? [] : [old, args.text]));
    // A window that already shows the file goes on showing the old words when the file is written behind its back (new-3, 27 Dec 2026): it gets them itself.
    const shown = there ? await intoWindow(target, args.text, run, page) : "none";
    if (shown === "typed") return { text: `error: somebody has typed into ${target} in its open window since, and nothing was written over: look at it and add what is missing there` };
    const now = there ? await textIn(target, run) : null;
    const live = !there && !args.open_with && await seen(rt) && await writeLive(target, steps, { rt, run, write: writeText }); // the page is seen being written
    if (!live && (rich ? !sameText(now, args.text) : now !== args.text)) await writeText(target, args.text, run);
    if (!there || again) rememberWritten(target);
    wrote(target, args.text); savedBeside(target);
    if (!live) await run("/usr/bin/open", ["-g", "-b", TEXTEDIT, target], { timeout: 15000 }).catch(() => {});
    if (shown === "unknown") return { text: `ok: ${target} now holds the new text. A window that was open with it may still show the old words: close it and open the file again` };
    // open_with (merged steps, merge.js): the saved file also opens in that app (a browser for HTML), in the background.
    if (args.open_with) {
      try { await run("/usr/bin/open", ["-g", ...openTarget(String(args.open_with)), target], { timeout: 15000 }); } catch (e) { return { text: `error: saved ${target} and opened it in TextEdit, but ${args.open_with} could not open it: ${e.message}` }; }
      return { text: `ok: saved plain text to ${target}${other}, opened it in TextEdit and in ${args.open_with}` };
    }
    if (page) return { text: `ok: saved the page to ${target}${other} and opened it in TextEdit, with its headings and tables as they are to look. On it now:\n${(await textIn(target, run) ?? "").replace(/[\u2028\u2029]/g, "\n").replace(/\n{2,}/g, "\n").trim().slice(0, 1200)}` };
    return { text: again ? `ok: ${target} now holds the new text instead of the one you wrote before; it is open in TextEdit` : `ok: saved ${rich ? "the text" : "plain text"} to ${target}${other} and opened it in TextEdit` };
  }
  const words = bare(args.text), steps = await seen(rt) ? stepsOf(words) : [words], parts = lines(steps[0]); // seen being written, and TextEdit's other pages in the Dock
  await osascript(`tell application id ${asq(TEXTEDIT)}
    if (count of documents) > 0 then
      try
        set d to document 1
        if text of d is "" and (path of d is missing value) then
          set text of d to ${parts}
          ${grown(steps)}
          return "on the empty page"
        end if
      end try
    end if
    set d to make new document with properties {text:${parts}}
    ${grown(steps)}
  end tell`, 15000, run); // an empty new page that is in front already is the one (invite, 27 Dec 2026: a second one was left lying empty)
  return { text: "ok: created new plain-text document in TextEdit" };
}
