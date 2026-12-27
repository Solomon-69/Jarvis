// Which open window a name means. The whole name first, then without the word for its kind ("the English one", "the budget document"). A name that
// fits nothing or several windows is an error: Claude goes on from there, and nothing has been touched.
import { isBrowser } from "../weblink.js";
import { fits } from "../which/pick.js";

export class Unclear extends Error {}
const low = (s) => String(s ?? "").toLowerCase();
const KIND = "windows?|documents?|docs?|files?|notes?|letters?|pages?|versions?|texts?|sheets?|spreadsheets?|lists?|ones?|pdfs?";
export const short = (t) => { const s = String(t).replace(/\s+[–—-]\s+(?:edited|\d+ pages?|page \d+.*)$/i, "").replace(/\.\w{2,5}$/, "").trim() || String(t); return s.length > 48 ? `${s.slice(0, 46).trim()}…` : s; };
/** Brings an app to the front in the usual way, with its rules. Loaded late: tools.js itself knows the tools that ask for this. */
export const bringForward = async (app) => (await import("../tools.js")).openApp(app, { front: true });
/** The ways to look for a name, the most exact first. */
export function ways(name) {
  const s = String(name).trim(), of = new RegExp(`^(?:${KIND}) (?:called|named|with|about|for|of) (?:the )?(.+)$`, "i").exec(s)?.[1], bare = new RegExp(`^(.+?) (?:${KIND})$`, "i").exec(s)?.[1];
  return [s, of, bare].filter(Boolean);
}

/** What is on the screen: { list: front first, front: the app in front, apps }. */
export async function onScreen(x) {
  const [at, now] = await Promise.all([x.op("opened", { tabs: [] }, 2000), x.op("windows", {}, 2000).catch(() => ({ windows: [] }))]);
  const left = at.windows.filter((w) => w.seen && w.title), list = [];
  for (const w of now.windows ?? []) {
    const i = left.findIndex((o) => o.title === w.title && low(o.app) === low(w.app));
    if (i >= 0) list.push({ ...left.splice(i, 1)[0], left: Number(String(w.frame).split(",")[0]) || 0 });
  }
  const all = [...list, ...left.map((w) => ({ ...w, left: 0 }))];
  remember(all);
  return { list: all, front: at.front, apps: at.apps };
}
const ONE_PAPER = /^com\.(?:apple\.(?:textedit|preview|(?:iwork\.)?(?:pages|numbers|keynote))|microsoft\.(?:word|excel|powerpoint))$/; // a browser or the Finder shows something else in the same window a moment later
const names = new Map(), MOST_NAMES = 200; // a name that a window had -> that window's number; null when two had it at once
function remember(list) {
  const now = new Map();
  for (const w of list) { const n = low(short(w.title)); now.set(n, now.has(n) || !w.id || !ONE_PAPER.test(low(w.bundle)) ? null : w.id); }
  for (const [n, id] of now) { names.delete(n); names.set(n, id); }
  while (names.size > MOST_NAMES) names.delete(names.keys().next().value);
}
export async function frontWindow(x, seen, app = seen.front) {
  const id = app && (await x.op("window", { app }, 2000).catch(() => ({}))).windowId, hit = seen.list.find((w) => w.id === id);
  if (!hit) throw new Unclear("the window in front is not known");
  return hit;
}

/** The one window called `name` among `list`, or null when nothing is called so. */
export function called(name, list) {
  for (const way of ways(name)) {
    const hits = list.map((w) => ({ w, n: Math.max(fits(way, w.title), fits(way, short(w.title))) })).filter((h) => h.n), exact = hits.filter((h) => h.n === 2);
    if (hits.length === 1 || exact.length === 1) return (exact[0] ?? hits[0]).w;
    if (hits.length) throw new Unclear(`${hits.length} windows are called “${name}”`);
  }
  // TextEdit names a page that was never saved after its words, and anew when they change: "Birthday Party Invitation 4" was called 6 twenty seconds later (invite,
  // 27 Dec 2026). The same window is meant, and only that one: "Chapter 6" is never taken for "Chapter 4" because the names are alike.
  const id = ways(name).map((way) => names.get(low(way))).find(Boolean);
  return (id && list.find((w) => w.id === id)) || null;
}
/** What lies open, front first, for an answer that says that a name was not found. */
export const openNames = (list, most = 8) => list.slice(0, most).map((w) => `“${short(w.title)}”`).join(", ");
// "The table on the left, the calendar on the right" (peaks, 27 Dec 2026): what stands in a window, not what it is called.
const THINGS = [
  [/^(?:tables?|spreadsheet|sheet)$/, /^com\.(?:apple\.(?:iwork\.)?numbers|microsoft\.excel)$/], [/^notes?$/, /^com\.apple\.notes$/], [/^(?:calendar|diary)$/, /^com\.apple\.ical$/],
  [/^(?:page|document|letter|text|paper|list)$/, /^com\.(?:apple\.textedit|apple\.(?:iwork\.)?pages|microsoft\.word)$/], [/^(?:slides?|presentation|slide ?show|talk)$/, /^com\.(?:apple\.(?:iwork\.)?keynote|microsoft\.powerpoint)$/],
  [/^(?:e-?mails?|inbox)$/, /^com\.apple\.mail$/], [/^(?:folder|files)$/, /^com\.apple\.finder$/], [/^(?:web ?(?:page|site)|page|article|internet|browser|search(?:es)?)$/, null],
];
/** The front window of the one app that shows such a thing, or null when there is none, or when two apps do. */
export function thing(name, list, front = null) {
  const word = low(name).replace(/^(?:the|my|that|this) /, "").trim();
  if (front && THINGS.some(([said, bundle]) => said.test(word) && (bundle ? bundle.test(low(front.bundle)) : isBrowser(front.app)))) return front; // "the page" with an article in front is that one
  for (const [said, bundle] of THINGS) {
    const of = said.test(word) ? list.filter((w) => (bundle ? bundle.test(low(w.bundle)) : isBrowser(w.app))) : [];
    if (of.length) return new Set(of.map((w) => low(w.bundle))).size === 1 ? of[0] : null;
  }
  return null;
}
export async function windowOf(x, ref, seen) {
  if (ref.front) return frontWindow(x, seen);
  const hit = called(ref.name, seen.list);
  if (hit) return hit;
  const app = seen.apps.find((a) => ways(ref.name).some((w) => fits(w, a.name) === 2)); // "next to Safari"
  const shown = app ? null : thing(ref.name, seen.list);
  if (shown) return shown;
  if (!app) throw new Unclear(`no window on the screen is called “${ref.name}”; front first there are ${openNames(seen.list)}`);
  return frontWindow(x, seen, app.id);
}

/** The two that were opened last, when they also lie on top: a letter and its translation, just written, above seven older pages (invite, 27 Dec 2026). */
const justMade = (own) => { const last = [...own].sort((a, b) => b.id - a.id).slice(0, 2); return last.length === 2 && last.every((w) => own.indexOf(w) < 2) ? last : null; };
/** "The two letters": the two windows that can only be meant. */
export function twoOf(seen, { both, app }) {
  const { list } = seen, mine = list.filter((w) => low(w.bundle) === low(seen.front)), two = (l) => (l.length === 2 ? l : null);
  if (app) { const of = list.filter((w) => fits(app, w.app)); if (of.length === 2) return of; throw new Unclear(`${app} has ${of.length} windows on the screen`); }
  if (!both) { const hit = two(list) ?? (two(mine) && mine.every((w) => list.indexOf(w) < 2) ? mine : null); if (hit) return hit; throw new Unclear(`${list.length} windows are on the screen`); }
  const papers = list.filter((w) => !isBrowser(w.app) && low(w.bundle) !== "com.apple.finder"), word = both.replace(/ies$/, "y").replace(/s$/, "");
  const own = papers.filter((w) => low(w.bundle) === low(seen.front)), hit = two(papers.filter((w) => fits(word, w.title))) ?? two(own) ?? two(papers) ?? justMade(own);
  if (!hit) throw new Unclear(`it is not clear which two ${both} are meant: open are ${openNames(papers)}`);
  return hit;
}
