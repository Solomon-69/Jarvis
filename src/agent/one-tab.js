// One tab for one site. A page Jarvis opened for an earlier request gives its tab to the next page of the same site, wherever in the row it stands:
// Safari filled up with a tab for every map of GeoGuessr (29 Dec 2026). Never the user's tab, never a second page of one and the same request
// ("the page about otters and the one about tides"), never a match against others. GeoGuessr keeps one tab in all: Jarvis's other ones are closed.
import { readLine } from "../fast/slim.js";
import { isOwnGame } from "./geoguessr/own-games.js";

const COMES_MS = 900, LOOK_MS = 60;
const host = (u) => { try { return new URL(u).host.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const GAME = /(?:^|\.)geoguessr\.com$/, MATCH = /\b(?:duels?|party|live challenge|battle royale)\b/i;
/** One request, also while its sentence is still being heard; not knowing counts as one. */
const sameAsk = (a, b) => { const [x, y] = [a, b].map((s) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()); return !x || !y || x.startsWith(y) || y.startsWith(x); };
/** "geoguessr" of geoguessr.com: a tab whose address was not noted is known by its name. */
const label = (h) => h.split(".").at(-2) ?? "";

/** Jarvis's own tabs of the site of `url` that may be used again: { key, title, active, window }, the one in front first. */
async function own(book, app, url, words, here) {
  const site = host(url), game = GAME.test(site), later = (m) => game || !sameAsk(m.words, words), sure = game && isOwnGame(here);
  if (!site || !sure && !book?.mine?.some((m) => m.tab && later(m) && (host(m.url) === site || (game && !m.url)))) return null;
  const at = await book.look([app]);
  book.note(at);
  const front = book.frontWindow(at, app);
  const tabs = at.tabs.filter((t) => {
    if (sure && t.active && t.window === front) return true; // a game Jarvis started itself, whatever its title
    const m = book.mine.find((x) => x.tab === t.key);
    return m && later(m) && !book.doubtful(t) && !MATCH.test(t.title) && (game ? String(t.title).toLowerCase().includes(label(site)) : host(m.url) === site);
  });
  return { game, tabs: tabs.sort((a, b) => (b.window === front) - (a.window === front) || !!b.active - !!a.active), front };
}

/** Puts a tab of the front window in front: true when it shows. */
async function raise(x, app, tab, sleep) {
  if (tab.active) return true;
  const hits = String(await x.ax(app)).split("\n").map(readLine).filter((e) => e && /tab|radio/.test(e.role) && [e.name, e.value].includes(tab.title));
  if (!hits.length) return false;
  await x.click(app, hits.at(-1).n);
  for (const end = Date.now() + COMES_MS; Date.now() < end; await sleep(LOOK_MS)) if ((await x.page(app).catch(() => null))?.title === tab.title) return true;
  return false;
}

/** True when a tab of Jarvis's own for this site stands in front now and may take the new address. */
export async function oneTab(x, app, url, words, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const shown = GAME.test(host(url)) ? (await x?.page?.(app).catch(() => null))?.url : null;
  if (GAME.test(host(url)) && await x?.reuseOwnGame?.(app, shown).catch(() => false)) return true; // told by the address, also after a restart (geoguessr/own-tabs.js)
  const book = x?.opened, found = book ? await own(book, app, url, words, shown) : null;
  if (!found?.tabs.length) return false;
  const [first] = found.tabs, here = first.window === found.front && await raise(x, app, first, sleep);
  const spare = found.game ? found.tabs.filter((t) => !here || t !== first).map((t) => t.key) : [];
  if (spare.length) await book.shut({ tabs: spare }).catch(() => {}); // what is not closed stays; the next page opens all the same
  return here;
}
