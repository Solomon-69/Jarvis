// What Jarvis knows about where things are: the layouts of the apps on this Mac (apps.js), of popular web pages (sites.json, made by
// tools/maps/) and the ways that worked before (routes.js). A task gets only the part that fits its words, for the app or page in
// front and the ones it names: a few lines, so the first step can go straight to the right control. Names and places only.
import { APP_LINKS, linksText } from "./app-links.js";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { knownHighRisk } from "../executor/highrisk.js";
import { newestOf } from "../platform/newest.js";
import { appMap, installed, mapDir } from "./apps.js";
import { routesFor } from "./routes.js";
import { bundleOf } from "./bundles.js";
import { bestKnow, knowOf } from "./know.js";
import { NAMED, knowOfSite } from "./know-sites.js";
import { frenchMenus, frenchWords } from "./french.js";
import { best, tokens, wanted } from "./words.js";

const MOST = 3; // apps and sites in one task
let sites = null, names = null;
const allSites = () => (sites ??= (() => { try { return JSON.parse(readFileSync(new URL("./sites.json", import.meta.url), "utf8")); } catch { return {}; } })());
export const siteMap = (host) => allSites()[host] ?? allSites()[String(host).replace(/^(?:www|m|en)\./, "")] ?? (Object.hasOwn(NAMED, host) ? {} : null);

// Site names that are ordinary words too count only when something says a site is meant: "on Medium", "target.com".
const PLAIN = new Set("target next time times wish indeed medium notion chess max x fool discover change here shop who boots argos wise linear zoom ring slack signal discord threads monday stripe claude messenger weather maps translate news windy live office support salon slate vice wired variety fortune people nature science cell play music video photos drive books mail calendar docs meet figma canva miro steam epic path square bible quizlet genius vogue apple adobe intel oracle dell orange free".split(" "));
function siteNames() {
  if (names) return names;
  names = [];
  for (const [host, m] of Object.entries(allSites())) for (const n of m.n ?? []) names.push({ n: n.toLowerCase(), host, plain: PLAIN.has(n.toLowerCase()) || n.length < 4 });
  for (const [host, all] of Object.entries(NAMED)) for (const n of all) if (!names.some((k) => k.n === n)) names.push({ n, host, plain: false });
  names.sort((a, b) => b.n.length - a.n.length);
  return names;
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The sites the words name, the longest name first: "BBC Weather" before "BBC". */
export function sitesIn(words) {
  let text = ` ${String(words).toLowerCase().replace(/[^\p{L}\d.'&+-]+/gu, " ")} `;
  const out = [];
  for (const { n, host, plain } of siteNames()) {
    if (!text.includes(n)) continue;
    const re = plain ? new RegExp(`\\b(?:on|in|from|at|to|open|visit|via|using|sur|dans)\\s+(?:the\\s+)?${esc(n)}(?=[\\s.,'])(?!\\s+(?:app|folder|file)\\b)`, "u") : new RegExp(`(?<![\\p{L}\\d.])${esc(n)}(?![\\p{L}\\d-])`, "u");
    if (!re.test(text)) continue;
    if (!out.includes(host)) out.push(host);
    text = text.replace(re, " ");
    if (out.length >= MOST) break;
  }
  return out;
}

/** The apps the words name. */
export function appsIn(words, list = installed()) {
  const text = ` ${String(words).toLowerCase()} `, out = [];
  for (const a of [...list].sort((x, y) => y.name.length - x.name.length)) {
    const n = a.name.toLowerCase().replace(/^microsoft |^adobe | creator studio$| \d{4}$/g, "");
    if (n.length < 4 && !/^(?:tv)$/.test(n)) continue;
    // Preview, Notes, Mail and Clock are words as well: with a capital, or after "in", "open", "with" or before "app".
    if (new RegExp(`(?:\\b(?:in|open|with|on|from|into|launch|dans|avec)\\s+${esc(n)}\\b|\\b${esc(n)} (?:app|window)\\b)`).test(text) || new RegExp(`(?<![.?!]\\s|^)\\b${esc(a.name.replace(/^Microsoft |^Adobe | Creator Studio$| \d{4}$/g, ""))}\\b`).test(String(words))) out.push(a);
    if (out.length >= MOST) break;
  }
  return out;
}

const key = (r) => (r[1] ? `${r[0]} (${r[1]})` : r[0]);
export function appText(m, all) {
  // The app's own name is in half of its commands ("Quit Premiere") and says nothing about which one is meant.
  const own = new Set(tokens(`${m.name ?? ""} ${(m.menus?.[0]?.[0] ?? "").split(" > ")[0]}`)), want = new Map([...all].filter(([w]) => !own.has(w)));
  const menus = best(want, m.menus ?? [], (r) => r[0], 12), controls = best(want, m.controls ?? [], (c) => c.replace(/^\S+ /, ""), 8), pages = best(want, m.pages ?? [], (p) => p[0], 4);
  const know = knowOf(m.id), how = know ? bestKnow(all, know.lines).map((l) => l[1]) : [];
  const rows = [linksText(m.id), know?.always && `where things are: ${know.always}`, how.length && `how: ${how.join(".\n  how: ")}`, menus.length && `menu commands that may fit: ${menus.map(key).join("; ")}`, controls.length && `controls: ${controls.join("; ")}`, pages.length && `pages: ${pages.map((p) => `${p[0]} (${p[1]})`).join("; ")}`].filter(Boolean);
  return rows.length ? `${m.name}: ${rows.join("\n  ")}` : "";
}

export function siteText(host, m, want, { open = false } = {}) {
  const links = best(want, m.l ?? [], (l) => l[0], 6), rest = (m.l ?? []).filter((l) => !links.includes(l)).slice(0, Math.max(0, 6 - links.length));
  const know = knowOfSite(host), how = know ? bestKnow(want, know.lines).map((l) => l[1]) : [];
  const rows = [know && `where things are: ${know.always}`, how.length && `how: ${how.join(".\n  how: ")}`,
    // The site is open: its own search box, as a person uses it.
    m.s && (open ? !m.b && "search: click the search field of the page and type, in this tab" : `search by link: ${m.s.replace("{{{s}}}", "WORDS")}`), m.sort && `sort by adding &${m.sort.p}= one of ${m.sort.o.map(([t, v]) => `${v} (${t})`).join(", ")}`,
    m.t?.length && `ready links: ${m.t.map(([t, u]) => `${t} ${u}`).join("; ")}`, m.b && `search box: "${m.b}"${m.o ? ` (opened by "${m.o}")` : ""}`,
    [...links, ...rest].length && `menu: ${[...links, ...rest].map(([t, p]) => `${t} ${p}`).join("; ")}`, m.f?.length && `on results: ${m.f.join("; ")}`, m.no && `cookie question: press "${m.no}"`].filter(Boolean);
  return rows.length ? `${host}: ${rows.join("\n  ")}` : "";
}

/** The map lines for a task: {text, names}. app: bundle id in front, host: the page in front. */
export function mapsFor(words, { app, host } = {}) {
  if (existsSync(join(mapDir(), "off"))) return { text: "", names: [], ids: [], hosts: [] }; // to time tasks without them (bench/hard)
  const want = wanted(words), hosts = sitesIn(words), named = appsIn(words), used = [], parts = [];
  if (host && !hosts.length && siteMap(host)) hosts.push(host);
  for (const h of hosts) { const t = siteText(h, siteMap(h), want, { open: h === host }); if (t) { parts.push(t); used.push(h); } }
  const ids = [...new Set([...named.map((a) => bundleOf(a.path)), ...(named.length || hosts.length ? [] : [app])].map((id) => newestOf(id)?.id ?? id))].filter((id) => id && !(knownHighRisk(id) && knownHighRisk(id).kind !== "browser"));
  for (const id of ids.slice(0, MOST)) { const m = appMap(id) ?? (APP_LINKS[id] && { name: named.find((a) => bundleOf(a.path) === id)?.name ?? id.split(".").at(-1) }), t = m && appText({ ...m, id }, frenchMenus(m.menus) !== frenchWords(words) ? wanted(words, { translate: true }) : want); if (t) { parts.push(t); used.push(m.name); } }
  const known = routesFor(tokens(words), { apps: ids, hosts });
  if (known.length) parts.push(`worked before:\n${known.map((r) => `  ${r}`).join("\n")}`);
  return { text: parts.join("\n"), names: used, ids, hosts };
}
