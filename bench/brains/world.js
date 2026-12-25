// A pretend Mac for bench/brains: notes, files, calendar, reminders, documents and settings held in memory. The tools have the
// names, arguments and answers of the real ones, so a model is judged on its planning, fast and without touching anybody's files.
import { runMath } from "../../src/agent/native-tools/math-tool.js";
import { rankNotes } from "../../src/agent/native-tools/notes-find.js";
import { runDates } from "../../src/agent/native-tools/dates.js";

const wild = (p) => new RegExp(`^${String(p).split("/").pop().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i");
const norm = (p) => String(p ?? "").replace(/^\/Users\/[^/]+/, "~").replace(/\/+$/, "").replace(/^\.$/, "~").replace(/^(?!~|\/)/, "~/");

export class World {
  constructor({ notes = [], files = {}, events = [] } = {}) {
    this.notes = notes.map((n, i) => ({ changed: 1000 - i, ...n }));
    this.files = { ...files }; // path -> text
    this.events = [...events];
    this.reminders = []; this.docs = []; this.made = []; this.settings = {}; this.opened = []; this.calls = [];
  }

  dir(p) {
    const d = norm(p), dirs = new Set(Object.keys(this.files).map((f) => f.slice(0, f.lastIndexOf("/"))));
    return [d, d.replace("~/", "~/Desktop/"), d.replace("~/", "~/Documents/")].find((x) => dirs.has(x)) ?? d;
  }

  run(name, a) {
    this.calls.push([name, a]);
    const f = this[`t_${name}`];
    return f ? f.call(this, a) : `error: unknown tool ${name}`;
  }

  t_notes({ query, add_to, text }) {
    if (add_to) {
      const n = this.notes.find((x) => x.title.toLowerCase() === String(add_to).toLowerCase()) ?? rankNotes(this.notes, add_to)[0];
      if (!n) return `error: no note is called “${add_to}”`;
      if (!text) return "error: text is required with add_to";
      n.text += `\n${text}`; n.added = text;
      return `ok: added to the note “${n.title}”`;
    }
    const found = rankNotes(this.notes, query);
    return found.length ? `ok: ${found.length} notes\n${found.slice(0, 5).map((n) => `## ${n.title}\n${n.text}`).join("\n\n")}` : `ok: no note mentions “${query}”`;
  }
  t_calculate(a) { return runMath(a).text; }
  t_new_note({ text }) { if (!text) return "error: text is required"; this.made.push(text); return `ok: a new note says “${text.slice(0, 100)}”`; }
  t_document({ title, text, table }) {
    if (typeof table === "string") try { table = JSON.parse(table); } catch { table = null; }
    if (!title || (!text && !table)) return "error: title and text or table are required";
    if (table && !(Array.isArray(table.columns) && Array.isArray(table.rows) && table.rows.every(Array.isArray))) return "error: table must be {columns: [..], rows: [[..]]}";
    this.docs.push({ title, text: text ?? "", table });
    return `ok: made ~/Documents/${title}.docx${table ? ` with a table of ${table.rows.length} rows` : ""} and opened it`;
  }
  t_check_dates(a) { return runDates(a).text; }
  t_calendar({ action, from, to, title, start, end }) {
    if (action === "add") {
      if (!title || !/^\d{4}-\d\d-\d\d/.test(start ?? "")) return "error: add needs title and start as YYYY-MM-DD HH:MM";
      this.events.push({ title, start, end, added: true });
      return `ok: added “${title}” on ${start} to the calendar Home`;
    }
    if (!/^\d{4}-\d\d-\d\d/.test(from ?? "")) return "error: list needs from as YYYY-MM-DD";
    const hits = this.events.filter((e) => (e.end ?? e.start).slice(0, 10) >= from.slice(0, 10) && e.start.slice(0, 10) <= (to || from).slice(0, 10)).sort((x, y) => (x.start < y.start ? -1 : 1));
    return hits.length ? `ok: ${hits.length} events\n${hits.map((e) => `- ${e.start}${e.end ? ` to ${e.end}` : ""}: ${e.title}`).join("\n")}` : `ok: nothing in Calendar from ${from} to ${to || from}`;
  }
  t_reminders({ title, due_date, due_time }) {
    if (!title) return "error: title is required for add";
    this.reminders.push({ title, due_date, due_time });
    return `ok: added reminder "${title}"${due_date ? ` due ${due_date} ${due_time ?? ""}` : ""}`;
  }
  t_files({ action, path, query, names, to, pattern }) {
    const first = Array.isArray(names) ? names[0] : names;
    if (!path && action === "move" && String(first ?? "").includes("/")) path = String(first).slice(0, String(first).lastIndexOf("/"));
    if (!path && action !== "find") return `error: path is required`;
    const all = Object.keys(this.files);
    if (action === "find") {
      const w = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const hit = all.filter((f) => w.length && w.every((x) => `${f} ${this.files[f]}`.toLowerCase().includes(x.replace(/\*/g, ""))));
      return hit.length ? `ok: ${hit.length} found\n${hit.join("\n")}` : `ok: no file matches “${query}”`;
    }
    if (action === "read") { const f = all.find((x) => x === norm(path)) ?? all.find((x) => x.endsWith(`/${String(path).split("/").pop()}`)); return f ? `ok: text of ${f}:\n${this.files[f]}` : `error: file not found: ${path}`; }
    const d = this.dir(path), here = all.filter((f) => f.slice(0, f.lastIndexOf("/")) === d);
    if (action === "make_folder") return `ok: made the folder ${norm(path)}`;
    if (action === "list" && d === "~") return "ok: ~ (4 items):\nDesktop\nDocuments\nDownloads\nPictures";
    if (!here.length) return `error: folder not found: ${path}`;
    if (action === "list") return `ok: ${d} (${here.length} items):\n${here.map((f) => f.split("/").pop()).join("\n")}`;
    if (action === "move") {
      const list = Array.isArray(names) ? names : names ? [names] : [];
      if (!to || !list.length) return "error: move needs path (the folder), names and to";
      const pick = here.filter((f) => list.some((p) => wild(p).test(f.split("/").pop())));
      if (!pick.length) return `error: nothing in ${d} matches ${list.join(", ")}`;
      const target = /^[~/]|^(?:Desktop|Documents|Downloads)\//i.test(to) ? norm(to) : `${d}/${to}`;
      for (const f of pick) { this.files[`${target}/${f.split("/").pop()}`] = this.files[f]; delete this.files[f]; }
      return `ok: moved ${pick.length} to ${target}: ${pick.map((f) => f.split("/").pop()).join(", ")}`;
    }
    if (action === "rename_all") {
      if (!pattern?.includes("{n}")) return "error: rename_all needs pattern with {n}, such as trip-{n}";
      here.sort().forEach((f, i) => { this.files[`${d}/${pattern.replaceAll("{n}", i + 1)}${f.slice(f.lastIndexOf("."))}`] = this.files[f]; delete this.files[f]; });
      return `ok: renamed ${here.length} file(s) in ${d}`;
    }
    return "error: action must be list, find, read, rename_all, move or make_folder";
  }
  t_mac_settings({ page, volume }) { if (volume != null) this.settings.volume = String(volume); if (page) this.settings.page = page; return `ok: ${volume != null ? `volume ${volume}` : `opened ${page}`}`; }
  t_system_appearance({ mode }) { this.settings.mode = mode; return `ok: ${mode} mode`; }
  t_open_app(a) { this.opened.push(a); return `ok: ${a.app} is open in the background`; }
  t_quit_app({ app }) { this.settings.quit = app; return `ok: quit ${app}`; }
  t_observe({ app }) { return `ok: ${app} shows its main window`; }
  t_click() { return "error: no such element"; }
  t_type_text() { return "error: no text field has the focus"; }
  t_press_key() { return "ok"; }
  t_scroll() { return "ok"; }
  t_system_popup() { return "ok: no pop-up is open"; }
}
