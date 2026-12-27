// Which of the tabs, windows and documents that are open now a request means (words.js). Names are looked for in the titles as whole words. A name
// that fits nothing, or fits several where one was meant, is an error: the agent takes over, and nothing has been touched.
import { isBrowser } from "../weblink.js";

/** Apps whose windows and tabs are closed one by one here; any other app goes the way it went before. */
export const KNOWN = { "com.apple.safari": "Safari", "com.google.chrome": "Google Chrome", "org.mozilla.firefox": "Firefox", "com.apple.finder": "Finder", "com.apple.textedit": "TextEdit", "com.apple.preview": "Preview", "com.apple.notes": "Notes" };
const low = (s) => String(s ?? "").toLowerCase();
const plain = (s) => low(s).normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const squash = (s) => plain(s).replace(/ /g, "");
const stem = (w) => (w.length > 3 ? w.replace(/s$/, "") : w);
const bareTitle = (t) => String(t).replace(/\.(?:\w{2,5})$/, "");

/** Is `title` called so? 2: exactly; 1: the words stand in it, in a row; 0: no. "Recipe" is "Recipes", "text edit" is "TextEdit". */
export function fits(name, title) {
  const n = plain(name).split(" ").map(stem), t = plain(title).split(" ").map(stem);
  if (!n[0]) return 0;
  if (squash(name) === squash(title) || squash(name) === squash(bareTitle(title)) || n.join(" ") === t.join(" ")) return 2;
  for (let i = 0; i + n.length <= t.length; i++) if (n.every((w, k) => w === t[i + k])) return 1;
  const all = squash(name); // "foot ball", "you tube"
  if (n.length > 1 && all.length > 5 && t.some((w) => w === stem(all))) return 1;
  return 0;
}

/** What is open in an app: [{ key | window, title, in, active }]. `at`: the helper's list; `front`: { id, titles } of the app's windows. */
export function things(at, app, kind, front = {}) {
  const web = isBrowser(app.name), rows = (id) => at.tabs.filter((t) => t.window === id), named = new Set(at.tabs.filter((t) => low(t.app) === low(app.name)).map((t) => t.title));
  const windows = at.windows.filter((w) => low(w.bundle) === low(app.id) && w.title && (w.seen || (front.titles?.includes(w.title) && !named.has(w.title)))), out = [];
  for (const w of windows) {
    const row = rows(w.id), asTabs = kind === "window" ? false : row.length > 1 || (web && row.length > 0);
    if (kind === "tab" && !web && !asTabs) continue;
    if (asTabs) out.push(...row.map((t) => ({ key: t.key, title: t.title, in: w.id, active: !!t.active, tab: true })));
    else out.push({ window: w.id, title: row[0]?.title || w.title, in: w.id, active: true, tab: web && kind !== "window" });
  }
  return out;
}
const fail = (why) => ({ why });
const quoted = (n) => `“${n}”`;

/** The things a name means: those of the window in front first. */
function named(name, all, front, many) {
  for (const list of [all.filter((x) => x.in === front), all]) {
    const hits = list.map((x) => ({ x, n: fits(name, x.title) })).filter((h) => h.n), exact = hits.filter((h) => h.n === 2);
    if (!hits.length) continue;
    if (many || hits.length === 1) return hits.map((h) => h.x);
    return exact.length === 1 ? [exact[0].x] : fail(`${hits.length} are called ${quoted(name)}`);
  }
  return fail(`nothing open is called ${quoted(name)}`);
}
function allNamed(names, all, front, many) {
  const out = [];
  for (const n of names) { const hit = named(n, all, front, many); if (hit.why) return hit; if (hit.some((h) => out.includes(h))) return fail(`${quoted(n)} was named twice`); out.push(...hit); }
  return out;
}

/** { hit: [...], stay: [...], current } for one step, or { why }. */
export function pick(step, all, front) {
  const here = all.filter((x) => x.in === front), current = here.find((x) => x.active) ?? (all.length === 1 ? all[0] : null);
  if (!all.length) return fail("nothing of that kind is open");
  const but = (hit, from = all) => ({ hit, stay: from.filter((x) => !hit.includes(x)), current, from });
  if (step.names) {
    const hit = allNamed(step.names, all, front, step.many);
    if (hit.why) return hit;
    const spare = (step.spare ?? []).flatMap((n) => all.filter((x) => fits(n, x.title)));
    return hit.some((h) => spare.includes(h)) ? fail("the same one is to stay and to go") : but(hit);
  }
  const own = step.self || step.others;
  if (own && !current) return fail("the one in front is not known");
  if (step.sole && all.length > 1) return fail("several are open");
  if (step.self && !step.all) return but([current]);
  const kept = step.except?.length ? allNamed(step.except, all, front, true) : [];
  if (kept.why) return kept;
  if (own) kept.push(current);
  // The others of a row of tabs are those beside the one in front; a window behind keeps its own. "All tabs" means every one.
  const row = current?.tab && kept.length && kept.every((k) => k.in === front), from = row ? here : all;
  return but(from.filter((x) => !kept.includes(x)), from);
}
