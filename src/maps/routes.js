// The ways that worked: after a job is done, which app or site it was in and the commands, buttons and keys that did it. Kept without
// what was said, typed, named or found: words of the request only when they are ordinary words of the menus or of asking, controls only
// by names the app's own map has. Everything else is a gap ("<text>", "<name>"). So a similar job starts from a way that is known to work.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { appMap, mapDir } from "./apps.js";
import { stem, tokens } from "./words.js";

const KEEP = 300, FILE = () => join(mapDir(), "routes.json");
const ASKING = new Set("find search sort filter rename move copy paste delete add create write draw save export print share play pause skip rotate crop resize bold italic total sum row column table chart picture image photo video song note reminder event calendar folder file zip pdf page tab window letter list document slide shape colour size price cheap date time map direction route weather news result comment release review form box button setting volume brightness translate define word meaning compare newest oldest biggest smallest first last next previous top bottom left right".split(" ").map(stem));
let all = null;
const load = () => { if (!all) { try { all = JSON.parse(readFileSync(FILE(), "utf8")); } catch { all = []; } } return all; };
export const forgetRoutes = () => { all = null; };

/** One step as a line without anything of the person's, or "" when it says nothing of use. */
export function plainStep(step, known) {
  const label = (v) => { const s = String(v).replace(/^(?:button|tab|link|field)\s+/i, ""); return known.has(s.toLowerCase()) ? `"${s}"` : "<name>"; };
  if (step.menu) return `menu ${(Array.isArray(step.menu) ? step.menu : [step.menu]).join(" > ").split(/\s*>\s*/).map((t) => (known.has(t.toLowerCase()) ? t : "<name>")).join(" > ")}`;
  if (step.save) return "save <name, folder>";
  if (step.choose) return "choose <file>";
  if (step.into !== undefined) return `type <text> into ${label(step.into)}`;
  if (step.key) return `key ${String(step.key).slice(0, 24)}`;
  if (step.type !== undefined) return "type <text>";
  if (typeof step.click === "string" && !/^\d+$/.test(step.click)) return `press ${label(step.click)}`;
  if (step.click !== undefined) return "press <place>";
  return "";
}

const labels = (id) => { const m = appMap(id), s = new Set(); for (const [p] of m?.menus ?? []) for (const t of p.split(" > ")) s.add(t.toLowerCase()); for (const c of m?.controls ?? []) s.add(c.replace(/^(?:(?:pop up |menu |radio |toggle )?button|check ?box|tab|search field|combo box|segmented control|slider)\s/, "").toLowerCase()); return s; };

/** Keeps a way that worked. did: [{app (bundle id), host, steps}]. */
export function remember(words, did, ms) {
  const last = did.filter((d) => d.steps?.length);
  if (!last.length) return null;
  const parts = [], menuWords = new Set();
  for (const d of last) {
    const known = labels(d.app), lines = d.steps.map((s) => plainStep(s, known)).filter(Boolean);
    for (const l of known) for (const t of tokens(l)) menuWords.add(t);
    if (!lines.some((l) => /^(?:menu|save|type <text> into "|press ")/.test(l) && !l.includes("<name>"))) continue;
    parts.push({ app: d.app, ...(d.host && { host: d.host }), steps: lines.slice(0, 14) });
  }
  if (!parts.length) return null;
  const about = [...new Set(tokens(words))].filter((t) => ASKING.has(t) || menuWords.has(t)).slice(0, 14);
  if (about.length < 2) return null;
  const same = (r) => JSON.stringify(r.parts) === JSON.stringify(parts);
  const list = load().filter((r) => !same(r)), row = { about, parts, ms, at: new Date().toISOString().slice(0, 10), n: (load().find(same)?.n ?? 0) + 1 };
  all = [row, ...list].slice(0, KEEP);
  try { mkdirSync(mapDir(), { recursive: true }); writeFileSync(FILE(), JSON.stringify(all)); } catch { /* kept in memory only */ }
  return row;
}

/** Up to two ways for a request like it, in the same app or site. */
export function routesFor(want, { apps = [], hosts = [] } = {}) {
  const w = new Set(want);
  return load().filter((r) => r.parts.some((p) => apps.includes(p.app) || (p.host && hosts.includes(p.host))))
    .map((r) => ({ r, s: r.about.filter((t) => w.has(t)).length / r.about.length })).filter((e) => e.s >= 0.6).sort((a, b) => b.s - a.s || b.r.n - a.r.n).slice(0, 2)
    .map(({ r }) => r.parts.map((p) => `${p.host ?? appMap(p.app)?.name ?? p.app}: ${p.steps.join(", ")}`).join("; then "));
}
