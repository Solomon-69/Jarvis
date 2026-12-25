// The layouts of the apps on this Mac: every menu command with its key, and the names of the controls round the work (toolbar, tabs,
// side bar). Learned by looking (learn), kept as labels only: nothing a person wrote, no file, person, site or account name. The maps
// that come with Jarvis (apps.json) are the start; what this Mac's own version shows replaces them, in <state>/maps/apps.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { knownHighRisk } from "../executor/highrisk.js";
import { readLine } from "../fast/slim.js";
import { platform } from "../platform/index.js";

const DIRS = ["/Applications", "/Applications/Utilities", "/System/Applications", "/System/Applications/Utilities", join(homedir(), "Applications"), "/System/Library/CoreServices/Applications", "/System/Cryptexes/App/System/Applications"];
const HERE = new URL("./apps.json", import.meta.url);
export const mapDir = () => join(process.env.OPENSKYDIVE_LOG_DIR || platform.stateDir(), "maps");
const fileOf = (id) => join(mapDir(), "apps", `${id.replace(/[^\w.-]/g, "_")}.json`);
const readJson = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };

let shipped = null;
const loaded = new Map();
/** The map of an app by its bundle id, or null. */
export function appMap(id) {
  if (!id) return null;
  if (loaded.has(id)) return loaded.get(id);
  shipped ??= readJson(HERE) ?? {};
  const m = readJson(fileOf(id)) ?? shipped[id] ?? null;
  loaded.set(id, m);
  return m;
}
export const forget = () => { loaded.clear(); shipped = null; apps = null; };

let apps = null, readAt = 0;
/** The apps on this Mac: [{name, path}], read again after ten minutes. */
export function installed(dirs = DIRS) {
  if (apps && Date.now() - readAt < 600_000) return apps;
  apps = [];
  const look = (d, deep) => { let l = []; try { l = readdirSync(d); } catch { return; } for (const f of l) { if (f.endsWith(".app")) apps.push({ name: f.slice(0, -4), path: join(d, f) }); else if (deep && !f.includes(".")) look(join(d, f), false); } };
  dirs.forEach((d) => look(d, true));
  readAt = Date.now();
  return apps;
}

/** Never looked at: password apps, terminals, tools that control the Mac, and Jarvis itself. */
export const leftOut = (id, name) => { const k = knownHighRisk(id) ?? knownHighRisk(name); return (k && k.kind !== "browser") || /^com\.solomon\.macpilot|openskydive|freefall/i.test(id); };

// A title with something of the person's in it: a quoted name, a site, a mail address, a file with an ending, a long number.
const PERSONAL = /["“”«»]|\S@\S|\b[\w-]+\.(?:com|org|net|fr|uk|io|co|pdf|docx?|png|jpe?g|txt|html?|mp4|mov|pages|numbers|blend\d?)\b|\d{4,}|^\d+[.)]?\s|\/|https?:/i;
export function cleanMenus(items) {
  const out = [], groups = new Map();
  for (const it of items) {
    if (it.holds) continue;
    // "Settings for example.com…" is the same command on every site.
    const path = it.path.map((t) => t.replace(/ (?:for|pour) [\w-]+(?:\.[\w-]+)+(…?)$/, " for this website$1"));
    if (path.some((t) => PERSONAL.test(t) || t.length > 48)) continue;
    const parent = path.slice(0, -1).join(" > ");
    groups.set(parent, (groups.get(parent) ?? 0) + 1);
    if (path.length > 2 && groups.get(parent) > 24) continue; // a long list under one name (fonts, languages) is one thing
    out.push(it.key ? [path.join(" > "), it.key] : [path.join(" > ")]);
  }
  return out;
}

const CONTROL = /^(?:(?:pop up |menu |radio |toggle )?button|check ?box|tab|search (?:text )?field|combo box|segmented control|slider)$/;
const INSIDE = /^(?:row|cell|outline row|list|table|outline|web area|html content|text entry area|article|link|browser|scroll area)$/;
/** Names of controls round the work: never what is inside lists, tables, pages or documents. */
export function cleanControls(tree) {
  const out = new Set();
  let skip = Infinity;
  for (const l of String(tree ?? "").split("\n")) {
    const e = readLine(l);
    if (!e) continue;
    if (e.depth <= skip) skip = Infinity; else continue;
    if (e.role === "menu bar") break;
    if (INSIDE.test(e.role) && e.role !== "scroll area") { skip = e.depth; continue; }
    const name = (e.name || e.help || "").trim();
    if (CONTROL.test(e.role) && name && name.length <= 32 && name.split(/\s+/).length <= 5 && !PERSONAL.test(name) && !/\d/.test(name)) out.add(`${e.role.replace(/ text field$/, " field")} ${name}`);
  }
  return [...out].slice(0, 40);
}

/** Reads an open app's layout and keeps it. x: the executor. */
export async function learn(x, { id, name, version = "", lang = "" }, log = () => {}) {
  if (!id || leftOut(id, name)) return null;
  const menus = cleanMenus(await x.menus(id));
  if (!menus.length) return null;
  const before = appMap(id), controls = cleanControls(await x.ax(id).catch(() => ""));
  const same = before?.version === version;
  const map = { name, version, at: new Date().toISOString().slice(0, 10), ...(lang && { lang }), menus, controls: [...new Set([...controls, ...(same ? before.controls ?? [] : [])])].slice(0, 60), ...(before?.pages && { pages: before.pages }) };
  mkdirSync(join(mapDir(), "apps"), { recursive: true });
  writeFileSync(fileOf(id), JSON.stringify(map));
  loaded.set(id, map);
  log(`map: ${name} ${version}: ${menus.length} commands, ${map.controls.length} controls`);
  return map;
}

export const learnedHere = (id) => existsSync(fileOf(id));
