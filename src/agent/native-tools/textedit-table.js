// A table on a TextEdit page: made, read and changed as rows (native/Sources/OSDNative/TextTable.swift does the page itself). By hand it took
// guessed clicks between cells and came out wrong (round r12, 27 Dec 2026).
import { existsSync, mkdirSync } from "node:fs";
import { basename, dirname, extname } from "node:path";
import { RuleError, checkReplace, checkWrite, newPageAsked } from "../../rules/index.js";
import { isOwnFile, rememberWritten } from "../../rules/own-files.js";
import { asq, exec, jxa, osascript, resolveHomePath } from "./sh.js";
import { seen, writeLive } from "./write-live.js";
import { settled } from "../../new-page.js";
import { writeText } from "./rich-text.js";
import { cancelBox } from "../opened.js";
import { correct, freeBeside } from "./last-page.js";
import { NO_SCRIPT } from "./may-script.js";

const APP = "com.apple.TextEdit", OP_MS = 12_000, ROWS_STEPS = 5;
export const TABLE_ACTIONS = ["create_table", "read_table", "edit_table"];
const isRows = (r) => Array.isArray(r) && r.length > 0 && r.every((l) => Array.isArray(l) && l.length > 0);
const words = (rows) => rows.map((l) => l.map((v) => String(v ?? "")));
/** The rows with their numbers, as cells are named by them: "4  Oliver  12  £15". */
const shown = (rows) => rows.map((l, i) => `${i + 1}\t${l.join("\t")}`).join("\n");

const op = (rt, args) => {
  if (typeof rt?.executor?.op !== "function") throw new Error("Jarvis's helper is not running");
  return rt.executor.op("texttable", { ...args, ...(!args.path && { app: APP }) }, OP_MS);
};

/** Brings the named page forward; the path of the page in front, or null for one that was never saved. */
const find = (document, run) => jxa(`const t = Application(${JSON.stringify(APP)}); if (!t.running()) throw new Error("no page is open in TextEdit");
  const want = ${JSON.stringify(String(document ?? "").replace(/\.(?:rtf|txt)$/i, "").toLowerCase())}, bare = (d) => d.name().replace(/\\.(?:rtfd?|txt)$/i, "").toLowerCase();
  const all = t.documents(); if (!all.length) throw new Error("no page is open in TextEdit");
  const d = want ? all.find((x) => bare(x) === want) || all.find((x) => bare(x).includes(want)) : all[0];
  if (!d) throw new Error("no open page is called that: " + all.slice(0, 8).map((x) => x.name()).join(", "));
  if (want) { const w = t.windows().find((x) => { try { return x.document().name() === d.name(); } catch (e) { return false; } }); if (w) w.index = 1; }
  let p = null; try { p = d.path(); } catch (e) {} JSON.stringify({ name: d.name(), path: p || null })`, 8000, run).then(JSON.parse);

/** The file that was opened a moment ago. `open` comes back before TextEdit shows the page, above all when it starts and brings back its old pages first:
 * a correction sent 1 s after the table was lost with "no open page is called that" (York, filmed 28 Dec 2026). So that page, and only that, is waited for. */
const COMING_MS = 6000, LOOK_MS = 250; let coming = { name: "", until: 0 };
const page = async (document, run) => {
  const wanted = String(document ?? "").replace(/\.(?:rtf|txt)$/i, "").toLowerCase();
  for (;;) {
    try { return await find(document, run); } catch (e) {
      if (!wanted || !coming.name.includes(wanted) || Date.now() > coming.until || !/no (?:open )?page is/.test(e.message)) throw e;
      await new Promise((r) => { setTimeout(r, LOOK_MS); });
    }
  }
};

const SAVE_MS = 4000, UNNAMED = /^(?:untitled|sans titre|sin t[ií]tulo|ohne titel|senza titolo)\b/i;
/** Saves the page where it is. A page nobody has named opens a panel when it is saved and waits for a name there: twice 8 s were lost so (27 Dec 2026).
 * TextEdit keeps such a page by itself, so it is left alone; and a panel that comes all the same is cancelled. True when it is saved. */
const save = async ({ name, path }, { run, rt }) => {
  if (!path || UNNAMED.test(name)) return false;
  try { await osascript(`tell application id ${asq(APP)} to save document ${asq(name)}`, SAVE_MS, run); return true; } catch (e) {
    rt?.log?.(`textedit: the page was changed but not saved: ${String(e.message).slice(0, 80)}`);
    if (typeof rt?.executor?.popups === "function") await cancelBox(rt.executor, APP).catch(() => {});
    return false;
  }
};

/** A new, empty page in front. TextEdit opens its pages of last time again a moment after it starts, in front of the new one: a table of lakes was put
 * on an old page about Edinburgh (lakes, 27 Dec 2026). So the new one is known by three things: its exact name, never saved, and empty. */
const newPage = async (run, rt) => {
  const name = String(await osascript(`tell application id ${asq(APP)} to return name of (make new document)`, 10_000, run)).trim();
  await settled(rt.executor, "TextEdit").catch(() => {});
  await jxa(`const t = Application(${JSON.stringify(APP)}), w = t.windows().find((x) => { try { const d = x.document(); return d.name() === ${JSON.stringify(name)} && !d.path() && d.text() === ""; } catch (e) { return false; } });
    if (!w) throw new Error("the new page is not there"); w.index = 1; "{}"`, 8000, run);
};

async function create({ rows, title, save_path, document }, { run, rt, home }) {
  if (!isRows(rows)) return { text: "error: rows must be a list of rows, the headings first" };
  const values = words(rows);
  if (!save_path) {
    if (document) await page(document, run); else await newPage(run, rt);
    await op(rt, { do: "add", rows: values, ...(title && { title }), ...(!document && { blank: true }) });
    return { text: `ok: the table is on ${document ? `“${document}”` : "a new TextEdit page, not saved yet"}:\n${shown(values)}` };
  }
  const asked = resolveHomePath(save_path, { ...(home && { home }), searchDesktop: true }), wanted = extname(asked).toLowerCase() === ".rtf" ? asked : `${asked.replace(/\.(?:txt|docx?|rtfd)$/i, "")}.rtf`;
  const target = existsSync(wanted) && !isOwnFile(wanted) && newPageAsked() ? freeBeside(wanted) : wanted; // the answer names the file it made
  checkWrite(target);
  const there = existsSync(target), own = there && isOwnFile(target);
  if (there && !own) checkReplace(target);
  mkdirSync(dirname(target), { recursive: true });
  const grow = !there && values.length > 2 && await seen(rt), make = (file, some) => op(rt, { do: "make", path: file, rows: some, ...(title && { title }) }), each = Math.max(1, Math.ceil((values.length - 1) / ROWS_STEPS));
  const steps = grow ? [1, ...values.map((_, i) => i + 1).filter((n) => n > 1 && n < values.length && (n - 1) % each === 0), values.length] : [];
  const live = grow && await writeLive(target, steps, { rt, run, write: (file, n) => make(file, values.slice(0, n)) }); // row after row, before their eyes
  if (!live) await make(target, values);
  if (!there || own) rememberWritten(target);
  if (!live) await run("/usr/bin/open", ["-g", "-b", APP, target], { timeout: 15_000 });
  coming = { name: basename(target, ".rtf").toLowerCase(), until: Date.now() + COMING_MS };
  return { text: `ok: saved ${target} and opened it in TextEdit; its table:\n${shown(values)}` };
}

/** How rows are to look, {"4": {bold, color}}, or null when nothing in it can be used. */
function looks(style) {
  if (!style || typeof style !== "object" || Array.isArray(style)) return null;
  const rows = Object.entries(style).map(([row, v]) => [row, { ...(typeof v?.bold === "boolean" && { bold: v.bold }), ...((v?.color ?? v?.colour) && { color: String(v.color ?? v.colour) }) }]).filter(([, v]) => Object.keys(v).length);
  return rows.length ? Object.fromEntries(rows) : null;
}

/** Sentences next to the table that the new cells made wrong: { "old": "new" }; "" takes one out. Gives back those that are not on the page.
 * With the page's own search box it took three steps and 8 s, and one of them pressed the wrong thing (Budapest, 29 Dec 2026). */
const reword = async (name, sentences, run) => JSON.parse(await jxa(`const t = Application(${JSON.stringify(APP)}), d = t.documents().find((x) => x.name() === ${JSON.stringify(name)}), missing = [];
  if (!d) throw new Error("the page is gone");
  for (const [from, to] of ${JSON.stringify(sentences)}) {
    const all = d.paragraphs(), i = all.findIndex((p) => p.includes(from));
    if (i < 0) { missing.push(from); continue; }
    const now = all[i].split(from).join(to), tidy = to ? now : now.replace(/ {2,}/g, " ").replace(/^ +/, "");
    d.paragraphs[i] = tidy;
  }
  JSON.stringify(missing)`, 8000, run));
const pairs = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).map(([k, to]) => [k.trim(), String(to ?? "").trim()]).filter(([k]) => k) : []);

async function edit(args, { run, rt }) {
  const { cells, add_rows, remove_rows, sort_by, descending, table } = args, style = looks(args.style), sentences = pairs(args.sentences);
  if (add_rows !== undefined && !isRows(add_rows)) return { text: "error: add_rows must be a list of rows" };
  if (args.style && !style) return { text: 'error: style names rows, as {"4": {"bold": true, "color": "red"}}' };
  const inTable = cells || add_rows || remove_rows?.length || sort_by || style;
  if (!inTable && !sentences.length) return { text: "error: edit_table needs cells, add_rows, remove_rows, sort_by, style or sentences" };
  let at;
  try { at = await page(args.document, run); } catch (e) {
    const done = e?.code === NO_SCRIPT && !inTable && await correct({ document: args.document, sentences }, { rt, run, write: writeText });
    if (done) return done;
    throw e;
  }
  const own = at.path && isOwnFile(at.path), r = await op(rt, !inTable ? { do: "read", ...(table && { table }) } : { do: "change", ...(cells && { cells: Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, String(v ?? "")])) }), ...(add_rows && { add: words(add_rows) }),
    ...(remove_rows?.length && { remove: remove_rows.map(String) }), ...(sort_by && { sort_by: String(sort_by), descending: !!descending }), ...(style && { style }), ...(table && { table }) });
  // The table first: what goes wrong with a sentence must not cost the cells.
  const missing = sentences.length ? await reword(at.name, sentences, run).catch((e) => { rt?.log?.(`textedit: sentences not changed: ${e.message}`); return sentences.map(([k]) => k); }) : [];
  const saved = await save(at, { run, rt });
  if (saved && own) rememberWritten(at.path);
  return { text: `ok: the table on “${at.name}” is now${saved ? ", saved" : at.path ? "" : " (the page was never saved)"}:\n${shown(r.rows)}${style ? `\nlook changed: ${Object.entries(style).map(([k, v]) => `row ${k} ${[v.bold === true && "bold", v.bold === false && "not bold", v.color].filter(Boolean).join(" and ")}`).join("; ")}` : ""}${sentences.length > missing.length ? `\nsentences changed: ${sentences.length - missing.length}` : ""}${missing.length ? `\nnot on the page in these words, so not changed: ${missing.map((m) => `“${m}”`).join(", ")}` : ""}` };
}

export async function runTextTable(args = {}, { run = exec, rt, home } = {}) {
  try {
    if (args.action === "create_table") return await create(args, { run, rt, home });
    if (args.action === "edit_table") return await edit(args, { run, rt });
    const at = await page(args.document, run), r = await op(rt, { do: "read", ...(args.table && { table: args.table }) });
    return { text: `ok: the table on “${at.name}”${r.tables > 1 ? ` (${r.tables} tables on it)` : ""}:\n${shown(r.rows)}` };
  } catch (e) {
    if (e instanceof RuleError || (e?.code === NO_SCRIPT && args.action === "create_table" && !args.save_path && !args.document)) throw e; // iwork.js has another way for a new page
    return { text: `error: ${e.message}` };
  }
}
