// The two web steps of a sentence that is still being spoken. web_go gives the browser an address and does not wait for the page: the
// next words are already coming. pick_result waits for the list it needs, and opens the n-th of it.
import { hands } from "../../hands.js";
import { whichBrowser } from "../browser.js";
import { openWeb, related, typeAddress, webTarget } from "../weblink.js";
import { tabFor, went } from "../same-tab.js";
import { searchInside } from "./own-search.js";
import { tidyOf } from "../tidy.js";
import { openedOf } from "../opened.js";
import { siteThere } from "./no-such-site.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms)), LIST_MS = 9000, MOVED_MS = 5000, THERE_MS = 7000;
const host = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return ""; } };

export async function runWebGo(args = {}, { rt } = {}) {
  const there = await siteThere(args.url, rt?.siteFind ? { find: rt.siteFind } : {});
  if (there.none) return { text: `error: there is no website at ${there.none}, so nothing was opened. It was probably heard wrong: search the web for the words of the name and open the site they mean` };
  const url = there.url ?? args.url, heard = there.was ? ` (heard as ${there.was}, which does not exist)` : "";
  const x = rt?.engine?.x, app = (await whichBrowser("open_app")).app, target = webTarget(app, { url });
  if (target.error) return { text: `error: ${target.error}` };
  if (!hands.apart) tidyOf(rt).opened(app); else hands.unseen?.worked({ app });
  if (typeof x?.go !== "function") return { app, text: await openWeb(app, target, { x }) };
  openedOf(rt); // from the first page on it is known whose it is
  const tab = await tabFor(x, app, url, { asked: args.tab });
  went.set(args, tab);
  // Typed at once, also from an empty tab, which has no page to read; the slower way only when the browser is not there yet.
  if (tab === "same" && !hands.apart && await searchInside(x, app, url)) return { app, text: `ok: ${host(url)} is searching` };
  if (await x.go(app, url, { newTab: tab !== "same", show: !hands.apart })) return { app, text: `ok: ${host(url)} is loading${heard}` };
  if (!(await x.page?.(app).catch(() => null))?.title) return { app, text: await openWeb(app, target, { x }) };
  await typeAddress(x, app, url, { newTab: tab !== "same" });
  return { app, text: `ok: ${host(url)} is loading${heard}` };
}

/** At the end of the sentence: did the page they asked for come? If not, it is opened the other way. */
export async function runWebThere({ url: said } = {}, { rt } = {}) {
  const there = await siteThere(said, rt?.siteFind ? { find: rt.siteFind } : {}), url = there.url ?? said;
  if (there.none) return { text: `error: there is no website at ${there.none}` };
  const x = rt?.engine?.x, app = (await whichBrowser("open_app")).app;
  const from = Date.now();
  for (const end = from + THERE_MS; Date.now() < end; await wait(80)) {
    const p = await x?.page?.(app).catch(() => null);
    if (p?.title && related(p.url, url) && (Date.now() - from > 2500 || (at(p.url, url) && p.loaded))) return { app, text: `ok: “${p.title.slice(0, 80)}” is open` };
  }
  return { app, text: await openWeb(app, webTarget(app, { url }), { x }) };
}

const LINE = /^\s*(\d+) (heading|link)(?: \(\w+\))? ?(.*)$/;
const name = (s) => s.replace(/^Description: /, "").replace(/, (?:Help|ID|Value|Description|URL|Secondary Actions): .*$/, "").trim();
// An advertisement among the results says so beside it, and is named after the site it leads to.
const advert = (lines, i) => lines.slice(Math.max(0, i - 3), i + 7).some((l) => /\b(?:sponsored|sponsorisé|annonce|promoted|gesponsert|patrocinado)\b/i.test(l)) || /\s(?:[\w-]+\.)+(?:com|org|net|io|fr|co|uk|de|app|ai)$/i.test(name(LINE.exec(lines[i])?.[3] ?? ""));
/** The results of a page: links that are also a heading, in order. Advertisements and the page's own headings are none. */
export function results(ax) {
  const lines = String(ax).split("\n"), rows = lines.map((l) => LINE.exec(l)).map((m) => m && { index: Number(m[1]), kind: m[2], name: name(m[3]) }), out = [];
  rows.forEach((r, i) => {
    if (r?.kind !== "heading" || r.name.length < 3) return;
    const near = [1, 2, 3, -1, -2].map((d) => rows[i + d]).find((l) => l?.kind === "link" && l.name && (l.name.startsWith(r.name.slice(0, 24)) || r.name.startsWith(l.name.slice(0, 24))));
    if (near && !advert(lines, i) && !/^(?:ad|sponsored|annonce)\b/i.test(r.name) && !out.some((o) => o.index === near.index)) out.push({ index: near.index, name: r.name });
  });
  if (out.length) return out;
  // A plain list, as Hacker News is: its links that read like titles.
  for (const r of rows) if (r?.kind === "link" && r.name.length > 14 && r.name.split(/\s+/).length > 2 && !NOT_TITLE.test(r.name) && !out.some((o) => o.name === r.name)) out.push({ index: r.index, name: r.name });
  return out.length > 4 ? out : [];
}
const NOT_TITLE = /\b(?:\d+\s+(?:comments?|points?|(?:minutes?|hours?|days?|months?|years?) ago)|privacy|terms|cookies?|log ?in|sign (?:in|up)|skip to|accessibility|see all|learn more)\b/i;

// The page that was asked for, with the same words searched for: the list of "Wisp" is not that of "Whisper".
const at = (u, from) => { const [a, b] = [new URL(u), new URL(from)]; return related(u, from) && a.pathname.startsWith(b.pathname) && [...b.searchParams].every(([k, v]) => !a.searchParams.has(k) || a.searchParams.get(k).toLowerCase() === v.toLowerCase()); };

export async function runPickResult({ n = 1, from } = {}, { rt, agent, signal } = {}) {
  const engine = rt?.engine, x = engine?.x, app = (await whichBrowser("open_app")).app;
  if (typeof x?.ax !== "function") return { text: "error: not available here" };
  let list = [], was = null;
  const words = from ? [...new URL(from).searchParams.values()].join(" ").toLowerCase().split(/\s+/).filter((w) => w.length > 3 && w !== "repositories") : [];
  const t0 = Date.now(), there = (u) => !from || Date.now() - t0 > 4000 || at(u, from);
  // The page before may still show for a moment: a list counts once the page says it is loaded, or has stood for a while.
  for (const end = Date.now() + LIST_MS; Date.now() < end && !signal?.aborted; await wait(150)) {
    const p = await x.page?.(app).catch(() => null);
    if (!p?.url || !/^https?:/.test(p.url) || !there(p.url)) continue;
    list = results(await x.ax(app).catch(() => ""));
    // YouTube keeps the videos of the page before under the new address for a moment: results speak of what was searched for.
    if (words.length && Date.now() - t0 < 4000 && !list.slice(0, 5).some((r) => words.filter((w) => r.name.toLowerCase().includes(w)).length >= Math.ceil(words.length * 0.6))) { was = null; continue; }
    if (list.length >= Math.max(1, n) && was === `${p.url} ${list[0].name}`) break;
    was = list.length ? `${p.url} ${list[0].name}` : null;
  }
  const pick = () => (n < 0 ? list.at(-1) : list[n - 1]);
  if (!pick()) { const p = await x.page?.(app).catch(() => null); rt.log?.(`pick_result: none on ${p?.url ?? "no page"}, loaded ${p?.loaded}, ${p?.none ?? ""}, asked for ${from ?? "any"}, ${(await x.ax(app).catch((e) => e.message)).length} chars`); return { text: "error: no list of results came up on that page" }; }
  const before = (await x.page?.(app).catch(() => null))?.url;
  // A page that is still being built moves its results about: the list is read again when the one meant is gone.
  let hit = pick(), r = null;
  for (let turn = 0; turn < 5 && !signal?.aborted; turn++) {
    if (turn) { await wait(250); list = results(await x.ax(app).catch(() => "")); hit = pick() ?? hit; }
    r = await engine.plan({ app, steps: [{ click: hit.index }] }, { signal, onStep: (s) => agent?.onStep?.(s) }).catch((e) => ({ ok: false, failed: { error: e.message } }));
    if (r?.ok !== false) break;
  }
  if (r?.ok === false) return { text: `error: ${r.failed?.error ?? "the press did not go through"}` };
  for (const end = Date.now() + MOVED_MS; Date.now() < end; await wait(80)) {
    const now = await x.page?.(app).catch(() => null);
    if (now?.url && now.url !== before) return { app, text: `ok: “${hit.name.slice(0, 80)}” is open` };
  }
  return { text: `error: “${hit.name.slice(0, 60)}” was pressed, but the page stayed the same` };
}
