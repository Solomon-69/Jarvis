// Writes a new document (.docx: Pages, Word, TextEdit and Google Docs open it) with headings, text, lists and tables in one call,
// saves it in Documents without replacing anything, reads it back and opens it behind the user's windows.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { exec, resolveHomePath, openFileArgs } from "./sh.js";

export const DOCUMENT_HELP = "Make a new document file with a title, text and optional table, saved and opened, in one call. Use it for a letter, report, list or table in a new document.";
export const DOCUMENT_PROPERTIES = {
  title: { type: "string", description: "Title, also the file name" },
  text: { type: "string", description: "Body text; lines starting with # are headings, with - are bullets" },
  table: {
    type: "object", description: "Optional table",
    properties: { columns: { type: "array", items: { type: "string" } }, rows: { type: "array", items: { type: "array", items: { type: "string" } } } }, required: ["columns", "rows"],
  },
  folder: { type: "string", description: "Where to save; Documents when left out" },
};

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function toHtml({ title, text, table }) {
  const out = [`<h1>${esc(title)}</h1>`];
  let list = false;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const item = /^\s*[-*•]\s+(.*)/.exec(line), head = /^(#{1,3})\s+(.*)/.exec(line);
    if (list && !item) { out.push("</ul>"); list = false; }
    if (item) { if (!list) { out.push("<ul>"); list = true; } out.push(`<li>${esc(item[1])}</li>`); }
    else if (head) out.push(`<h${head[1].length + 1}>${esc(head[2])}</h${head[1].length + 1}>`);
    else if (line.trim()) out.push(`<p>${esc(line)}</p>`);
  }
  if (list) out.push("</ul>");
  if (table) {
    const row = (cells, tag) => `<tr>${cells.map((c) => `<${tag} style="border:1px solid #999;padding:4px 8px;text-align:left">${esc(c)}</${tag}>`).join("")}</tr>`;
    out.push(`<table style="border-collapse:collapse;width:100%">${row(table.columns, "th")}${table.rows.map((r) => row(r, "td")).join("")}</table>`);
  }
  return `<html><head><meta charset="utf-8"><style>body{font-family:Helvetica;font-size:12pt}</style></head><body>${out.join("\n")}</body></html>`;
}

function freeName(dir, title) {
  const base = String(title).replace(/[/:\\]/g, "-").replace(/^\.+/, "").trim().slice(0, 80) || "Document";
  for (let i = 1; ; i++) { const f = join(dir, `${base}${i > 1 ? ` ${i}` : ""}.docx`); if (!existsSync(f)) return f; }
}

export async function runDocument(args = {}, { run = exec, home = homedir() } = {}) {
  const title = String(args.title ?? "").trim();
  if (!title) return { text: "error: title is required" };
  let table = args.table;
  if (typeof table === "string") try { table = JSON.parse(table); } catch { return { text: "error: table must be {columns, rows}" }; }
  if (table && !(Array.isArray(table.columns) && Array.isArray(table.rows) && table.rows.every(Array.isArray))) return { text: "error: table must be {columns: [..], rows: [[..]]}" };
  if (!table && !String(args.text ?? "").trim()) return { text: "error: text or table is required" };
  const dir = resolveHomePath(args.folder || "~/Documents", { home, searchDesktop: true });
  mkdirSync(dir, { recursive: true });
  const file = freeName(dir, title), html = join(tmpdir(), `doc-${process.pid}-${Date.now()}.html`);
  writeFileSync(html, toHtml({ title, text: args.text, table }));
  try { await run("/usr/bin/textutil", ["-convert", "docx", "-output", file, html]); } finally { rmSync(html, { force: true }); }
  const back = await run("/usr/bin/textutil", ["-convert", "txt", "-stdout", file]);
  const missing = [title, ...(table ? [...table.columns, ...table.rows.flat()] : [])].map(String).filter((s) => s.trim() && !back.includes(s.trim().split("\n")[0]));
  if (missing.length) return { text: `error: the document does not show ${missing.slice(0, 3).join(", ")}` };
  if (!process.env.OPENSKYDIVE_NO_OPEN) await run("/usr/bin/open", ["-g", ...await openFileArgs(file)]).catch(() => {}); // set by scripted tests: no window on a desk in use
  return { text: `ok: made ${file.replace(home, "~")}${table ? ` with a table of ${table.rows.length} rows` : ""} and opened it`, file };
}
