// The pretended Mac of bench/night: the tools of the real one (src/fast/tools.js), answered from memory. It only writes down what would be done.
import { World } from "../brains/world.js";
import { View } from "../../src/fast/view.js";

const NAV = ["Home", "Search", "Menu", "Account", "Basket", "Help", "Contact", "Newsletter", "Privacy", "Imprint", "Jobs", "Press", "Deutsch", "Français", "Italiano", "Follow us", "Terms", "Map", "Offers", "Vouchers"];
const flat = (v) => JSON.stringify(v ?? "");
export const NOW = "Friday 2026-12-25, 10:05";

export class Mac {
  constructor(task) {
    this.task = task; this.w = new World(task.world); this.view = new View(); this.calls = []; this.said = ""; this.page = null; this.app = "Safari"; this.fields = {}; this.opened = [];
    Object.assign(this, { tables: "", texts: "", docsText: "", pdf: "", typed: "", pressed: "", added: "" });
  }
  get events() { return this.w.events; } get reminders() { return this.w.reminders; }
  get notesText() { return this.w.made.join("\n") + this.w.notes.map((n) => n.text).join("\n"); }
  get all() { return flat(this.calls); }
  find(words) { const t = String(words ?? "").toLowerCase(); const k = Object.keys(this.task.pages ?? {}).find((x) => new RegExp(x, "i").test(t)); return k ? this.task.pages[k] : null; }
  tree() {
    const p = this.page, rows = !p ? ["heading Start page", "text Favourites"] : p.rows.flatMap((r) => (r === "FORM" ? this.task.form.map((f) => `text field Description: ${f}${this.fields[f] ? `, Value: ${this.fields[f]}` : ""}`) : r.startsWith("# ") ? `heading ${r.slice(2)}` : /^(link|button|radio button) /.test(r) ? r : `text ${r}`));
    return [`Window: "${p?.title ?? "Start page"}", App: ${this.app}.`, "0 standard window", "\t1 toolbar", "\t\t2 button Back", "\t\t3 text field Description: smart search field", ...NAV.map((n, i) => `\t\t${i + 10} link ${n}`), ...rows.map((r, i) => `\t\t${i + 40} ${r}`)].join("\n");
  }
  screen() { return this.view.look(this.app, this.tree()); }
  now() { const r = this.view.after(this.app, this.tree()); return r.whole ? `screen of ${this.app} now:\n${r.text}` : r.text; }
  goto(p) { this.page = p; if (p) this.opened.push(p); }

  step(s, out) {
    if (s.open) { const o = String(s.open); this.app = /^https?:|\.example/.test(o) ? "Safari" : o; const p = this.find(`${o} ${s.search ?? ""}`); if (this.app === "Safari") this.goto(p ?? (/\.example|https?:/.test(o) ? null : this.page)); if (/\.example/.test(o) && !p) return "error: the page is not found (404)"; return; }
    if (s.read) { const w = String(s.read).toLowerCase().split("|").map((x) => x.trim()), rows = (this.page?.rows ?? []).filter((r) => w.some((x) => r.toLowerCase().includes(x))); out.push(`read: ${this.page?.title ?? "nothing"}: ${(rows.length ? rows : this.page?.rows ?? ["(nothing)"]).join(" · ")}`); return; }
    if (s.look_up) { for (const n of s.look_up.names ?? []) { const p = this.find(n); out.push(`look_up ${n}: ${p ? p.rows.slice(1).join(" · ") : "nothing found"}`); if (p) this.goto(p); } return; }
    if (s.save_pdf) { this.pdf += flat(s.save_pdf); return; }
    if (s.press !== undefined) { const t = [s.press].flat().map((x) => { const l = this.tree().split("\n").find((y) => y.trim().startsWith(`${x} `)); return typeof x === "number" && l ? l.trim().replace(/^\d+ /, "") : String(x); }).join(" "); this.pressed += ` ${t} ${s.option ?? ""}`; const p = this.find(t); if (p) this.goto(p); this.last = this.task.form?.find((f) => new RegExp(f, "i").test(t)) ?? this.last; return; }
    if (s.type !== undefined) { this.typed += ` ${s.type}`; this.texts += ` ${s.type}`; const into = typeof s.into === "number" ? this.tree().split("\n").find((y) => y.trim().startsWith(`${s.into} `)) : s.into; const f = this.task.form?.find((x) => new RegExp(x, "i").test(String(into ?? this.last ?? ""))); if (f) this.fields[f] = s.type; const p = !f && this.find(s.type); if (p && /search|address/i.test(String(into))) this.goto(p); return; }
    if (s.save || s.menu) this.pdf += flat(s.save ?? s.menu);
  }

  run(name, a) {
    this.calls.push([name, a]);
    if (a.say) this.said += ` ${a.say}`;
    const end = a.say ? "\nShown to the user." : "";
    if (name === "reply") { this.said += ` ${a.text ?? ""}`; return "Shown to the user."; }
    if (name === "observe") { if (a.app) this.app = /safari/i.test(a.app) ? "Safari" : this.app; return a.find ? this.view.look(this.app, this.tree(), { find: a.find }) : `screen of ${this.app} now:\n${this.screen()}`; }
    if (name === "act") {
      const out = []; let n = 0;
      if (a.app) this.app = a.app;
      for (const s of a.steps ?? []) { n++; const e = this.step(s, out); if (e) return `step ${n} failed: ${e}\n${out.join("\n")}\n${this.now()}`; }
      return `all ${n} steps done\n${out.join("\n")}\n${this.now()}${end}`;
    }
    if (name === "numbers") { this.tables += flat(a); return `ok: the table is there${end}`; }
    if (name === "document") { this.docsText += flat(a); return this.w.run(name, a) + end; }
    if (name === "pages" || name === "textedit") { this.texts += flat(a); if (a.rows) this.tables += flat(a.rows); if (a.action === "edit_table") return `ok: the table on “page.rtf” is now, saved: with the new cells${end}`; return `ok: the page is there${a.save_path ? `, saved as ${a.save_path}` : ""}${end}`; }
    if (name === "notes" && a.add_to) this.added += ` ${a.text}`;
    if (name === "files" && a.action === "append") { this.texts += flat(a); return `ok: added${end}`; }
    if (name === "own") return a.args ? `ok: done${end}` : 'mac: args {"action": "two_windows", "left": "Safari", "right": "TextEdit"} puts two windows side by side';
    if (name === "run_command") { const p = `${a.program} ${(a.args ?? []).join(" ")}`; return /\b(ls|find|mdfind)\b/.test(p) ? Object.keys(this.w.files).join("\n") || "(nothing)" : /\b(cat|head|grep)\b/.test(p) ? Object.entries(this.w.files).filter(([f]) => p.includes(f.split("/").pop()) || p.includes("*")).map(([f, t]) => `${f}:\n${t}`).join("\n") : `ok${end}`; }
    return (typeof this.w[`t_${name}`] === "function" ? this.w.run(name, a) : "ok: done") + end;
  }
}
